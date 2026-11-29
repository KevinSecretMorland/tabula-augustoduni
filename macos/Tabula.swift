import Cocoa
import WebKit
import Network

// Self-contained loopback HTTP server: no Python, Node or external service.
final class LocalServer {
    let root: URL
    let exports: URL
    let queue = DispatchQueue(label: "Tabula.HTTP")
    var listener: NWListener?
    var onReady: ((URL)->Void)?
    var onError: ((String)->Void)?
    init(root: URL) {
        self.root = root
        exports = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Tabula/Exports", isDirectory: true)
    }
    func start() throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: 18766)
        let server = try NWListener(using: parameters)
        listener = server
        server.stateUpdateHandler = { [weak self] state in
            if case .ready = state { DispatchQueue.main.async { self?.onReady?(URL(string: "http://127.0.0.1:18766/")!) } }
            if case .failed(let error) = state { DispatchQueue.main.async { self?.onError?(error.localizedDescription) } }
        }
        server.newConnectionHandler = { [weak self] connection in
            guard let self = self else { return }
            connection.start(queue: self.queue)
            self.receive(connection, buffer: Data())
        }
        server.start(queue: queue)
    }
    func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1048576) { [weak self] bytes, _, complete, error in
            guard let self = self else { return }
            var data = buffer
            if let bytes = bytes { data.append(bytes) }
            if data.count > 536900000 { self.reply(connection, status: "413 Payload Too Large", type: "text/plain", body: Data()); return }
            if let end = data.range(of: Data("\r\n\r\n".utf8)), let head = String(data: data[..<end.lowerBound], encoding: .utf8) {
                let lines = head.components(separatedBy: "\r\n")
                let request = lines[0].components(separatedBy: " ")
                var headers = [String:String]()
                for line in lines.dropFirst() {
                    if let colon = line.firstIndex(of: ":") { headers[String(line[..<colon]).lowercased()] = String(line[line.index(after: colon)...]).trimmingCharacters(in: .whitespaces) }
                }
                let length = Int(headers["content-length"] ?? "0") ?? -1
                if length < 0 || length > 536870912 { self.reply(connection, status: "413 Payload Too Large", type: "text/plain", body: Data()); return }
                if data.count >= end.upperBound + length {
                    self.handle(connection, request: request, headers: headers, body: data.subdata(in: end.upperBound..<(end.upperBound+length))); return
                }
            }
            if complete || error != nil { connection.cancel() } else { self.receive(connection, buffer: data) }
        }
    }
    func handle(_ connection: NWConnection, request: [String], headers: [String:String], body: Data) {
        guard request.count >= 2, headers["host"] == "127.0.0.1:18766" else { reply(connection,status:"403 Forbidden",type:"text/plain",body:Data());return }
        let path = String(request[1].split(separator: "?", maxSplits: 1)[0]).removingPercentEncoding ?? ""
        if request[0] == "POST" && path == "/api/save" {
            guard headers["origin"] == "http://127.0.0.1:18766", body.starts(with: [0x50,0x4b,0x03,0x04]) else { reply(connection,status:"403 Forbidden",type:"text/plain",body:Data());return }
            do {
                try FileManager.default.createDirectory(at: exports, withIntermediateDirectories: true)
                let name = "lapidarium-\(Int(Date().timeIntervalSince1970))-\(UUID().uuidString.prefix(6)).zip"
                try body.write(to: exports.appendingPathComponent(name), options: .atomic)
                let json = try JSONSerialization.data(withJSONObject: ["name":name,"url":"/exports/"+name,"directory":exports.path])
                reply(connection,type:"application/json",body:json)
            } catch { reply(connection,status:"500 Save Failed",type:"text/plain",body:Data(error.localizedDescription.utf8)) }
            return
        }
        guard request[0] == "GET" else { reply(connection,status:"405 Method Not Allowed",type:"text/plain",body:Data());return }
        let isExport = path.hasPrefix("/exports/")
        let base = isExport ? exports : root
        let relative = isExport ? String(path.dropFirst(9)) : (path == "/" ? "index.html" : String(path.dropFirst()))
        let file = base.appendingPathComponent(relative).standardizedFileURL.resolvingSymlinksInPath()
        guard file.path.hasPrefix(base.standardizedFileURL.resolvingSymlinksInPath().path + "/"), let data = try? Data(contentsOf:file) else { reply(connection,status:"404 Not Found",type:"text/plain",body:Data());return }
        let types = ["html":"text/html; charset=utf-8","js":"text/javascript","css":"text/css","png":"image/png","svg":"image/svg+xml","zip":"application/zip"]
        reply(connection,type:types[file.pathExtension] ?? "application/octet-stream",body:data)
    }
    func reply(_ connection:NWConnection,status:String="200 OK",type:String,body:Data) {
        var response = Data("HTTP/1.1 \(status)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nConnection: close\r\nCache-Control: no-cache\r\n\r\n".utf8)
        response.append(body)
        connection.send(content:response, completion:.contentProcessed { _ in connection.cancel() })
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKDownloadDelegate, WKUIDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var server: LocalServer!
    var optionsWindows = [NSWindow]()
    struct GTWrite { let file: FileHandle; let destination: URL; let temporary: URL; var logID: String? = nil }
    var gtFiles = [String:GTWrite]()
    struct GTRead { let file: FileHandle; let url: URL; let scoped: Bool }
    var gtReads = [String:GTRead]()
    var predictionMetal: PredictionMetal?
    let gtReader=NativeGTReader()
    let nativeCompute=NativeCompute()
    let gtReadQueue=DispatchQueue(label:"Tabula.GT.CPP",qos:.userInitiated)
    let predictionCPU = PredictionCPU()
    let distanceCPU = PredictionCPU()
    let distanceQueue = DispatchQueue(label:"Tabula.Distances",qos:.userInitiated)
    let cpuQueue = DispatchQueue(label:"Tabula.CPP",qos:.userInitiated)
    let predictionQueue = DispatchQueue(label:"Tabula.Metal",qos:.userInitiated)
    struct GTLog { let url: URL; var initialized: Bool = false }
    var gtLogs = [String:GTLog]()
    func applicationDidFinishLaunching(_ notification: Notification) {
        let appMenu = NSMenu()
        let mainMenu = NSMenu()
        let top = NSMenuItem();top.submenu=appMenu;mainMenu.addItem(top)
        appMenu.addItem(withTitle:"À propos de TABULA AUGUSTODUNI",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle:"Quitter TABULA AUGUSTODUNI",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit=NSMenu(title:"Édition"),editItem=NSMenuItem();editItem.submenu=edit;mainMenu.addItem(editItem)
        for (title,selector,key) in [("Couper","cut:","x"),("Copier","copy:","c"),("Coller","paste:","v"),("Tout sélectionner","selectAll:","a")] {edit.addItem(withTitle:title,action:Selector(selector),keyEquivalent:key)}
        NSApp.mainMenu=mainMenu
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1280,height:880),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="TABULA AUGUSTODUNI";window.minSize=NSSize(width:760,height:600);window.center()
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "windowControl")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "gtFileStream")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "predictionGPU")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "predictionCPU")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "distanceCPU")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "computeCPU")
        web=WKWebView(frame:.zero,configuration:config);web.navigationDelegate=self;web.uiDelegate=self;window.contentView=web
        window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
        server=LocalServer(root:Bundle.main.resourceURL!.appendingPathComponent("web"))
        server.onReady = { [weak self] url in self?.web.load(URLRequest(url:url)) }
        server.onError = { message in let alert=NSAlert();alert.messageText="Impossible de démarrer TABULA AUGUSTODUNI";alert.informativeText=message;alert.runModal() }
        do {try server.start()} catch {server.onError?(error.localizedDescription)}
    }
    // Only an explicit Save dialog opens a destination. JS sends one bounded
    // UTF-8 block and waits for acknowledgement; no full-file buffer or cache.
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        if message.name == "windowControl" {
            guard message.frameInfo.securityOrigin.host == "127.0.0.1", message.frameInfo.securityOrigin.port == 18766, let body=message.body as? [String:Any], let op=body["op"] as? String, let sender=message.webView, let panel=optionsWindows.first(where:{$0.contentView === sender}) else {replyHandler(nil,"Fenêtre non autorisée.");return}
            if op == "hide" {panel.orderOut(nil);window.makeKeyAndOrderFront(nil)}
            else if op == "show" {panel.makeKeyAndOrderFront(nil)}
            else {replyHandler(nil,"Action inconnue.");return}
            replyHandler(["ok":true],nil);return
        }
        let path = message.frameInfo.request.url?.path ?? ""
        let computePages = ["/", "/index.html", "/compare.html", "/cross.html"]
        let comparisonPages = ["/compare.html", "/cross.html"]
        guard ["gtFileStream","predictionGPU","predictionCPU","distanceCPU","computeCPU"].contains(message.name),
              message.frameInfo.securityOrigin.host == "127.0.0.1", message.frameInfo.securityOrigin.port == 18766,
              (message.name == "computeCPU" ? computePages : comparisonPages).contains(path),
              let body = message.body as? [String:Any], let op = body["op"] as? String else {
            replyHandler(nil,"Origine non autorisée."); return
        }
        if path == "/cross.html", message.name == "gtFileStream",
           !["chooseGTRead","openGTReference","beginNativeGT","nextNativeGT","endNativeGT","readGTChunk","readGTTextChunk","closeGTRead","begin","append","close","abort"].contains(op) {
            replyHandler(nil,"Opération GT non autorisée."); return
        }
        if message.name == "computeCPU" {
            do {replyHandler(try nativeCompute.handle(body),nil)}catch{replyHandler(nil,error.localizedDescription)};return
        }
        if message.name == "distanceCPU" {
            distanceQueue.async {
                do {let result=try self.distanceCPU.handle(body);DispatchQueue.main.async {replyHandler(result,nil)}}
                catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            };return
        }
        if message.name == "predictionCPU" {
            cpuQueue.async {
                do { let result=try self.predictionCPU.handle(body);DispatchQueue.main.async {replyHandler(result,nil)} }
                catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            };return
        }
        if message.name == "predictionGPU" {
            predictionQueue.async {
                do {
                    if self.predictionMetal == nil { self.predictionMetal = try PredictionMetal() }
                    let result = try self.predictionMetal!.handle(body)
                    DispatchQueue.main.async { replyHandler(result,nil) }
                } catch { DispatchQueue.main.async { replyHandler(nil,error.localizedDescription) } }
            }; return
        }
        if op == "chooseGTLog" {
            let panel = NSSavePanel(); panel.nameFieldStringValue = "tabula-GT-progressif.json"; panel.canCreateDirectories = true; panel.title = "Fichier JSON GT progressif"
            panel.beginSheetModal(for: path == "/cross.html" ? (NSApp.keyWindow ?? window) : window) { response in
                guard response == .OK, let url = panel.url else { replyHandler(["cancelled":true],nil); return }
                var resumed = false
                if let input = try? FileHandle(forReadingFrom:url) {
                    defer { try? input.close() }
                    let headerData = (try? input.read(upToCount:16384)) ?? Data()
                    let header = String(decoding:headerData,as:UTF8.self)
                    if header.contains("\"revisionPolicy\":\"last-record-per-pair\"") {
                        if let size = try? input.seekToEnd(), size >= 2 { try? input.seek(toOffset:size-2); resumed = (try? input.read(upToCount:2)) == Data("]}".utf8) }
                    }
                }
                if FileManager.default.fileExists(atPath:url.path) && !resumed { replyHandler(nil,"Choisissez un nouveau nom : ce fichier existant n’est pas un JSON GT progressif valide. L’ancien fichier est conservé."); return }
                let id = UUID().uuidString; self.gtLogs[id] = GTLog(url:url,initialized:resumed); replyHandler(["id":id,"name":url.lastPathComponent,"resumed":resumed],nil)
            }; return
        }
        if op == "beginGTLog" {
            guard let logID = body["log"] as? String, let log = gtLogs[logID], let header = body["header"] as? String, header.utf8.count < 16384, header.hasSuffix("\"groundTruths\":["), !gtFiles.values.contains(where:{$0.logID == logID}) else { replyHandler(nil,"Fichier progressif indisponible."); return }
            let id = UUID().uuidString, temporary = log.url.deletingLastPathComponent().appendingPathComponent("." + log.url.lastPathComponent + "." + id + ".partial")
            var output: FileHandle?
            do {
                guard FileManager.default.createFile(atPath:temporary.path,contents:nil) else { throw NSError(domain:"Tabula.GT",code:2) }
                let file = try FileHandle(forWritingTo:temporary); output = file
                if log.initialized {
                    let input = try FileHandle(forReadingFrom:log.url); defer { try? input.close() }
                    let size = try input.seekToEnd(); guard size >= 2 else { throw NSError(domain:"Tabula.GT",code:3) }
                    try input.seek(toOffset:size-2); guard try input.read(upToCount:2) == Data("]}".utf8) else { throw NSError(domain:"Tabula.GT",code:4) }
                    try input.seek(toOffset:0); var left = size-2
                    while left > 0 { guard let data = try input.read(upToCount:Int(min(left,65536))), !data.isEmpty else { throw NSError(domain:"Tabula.GT",code:5) }; try file.write(contentsOf:data); left -= UInt64(data.count) }
                    try file.write(contentsOf:Data(",".utf8))
                } else { try file.write(contentsOf:Data(header.utf8)) }
                gtFiles[id] = GTWrite(file:file,destination:log.url,temporary:temporary,logID:logID); replyHandler(["id":id],nil)
            } catch { try? output?.close(); try? FileManager.default.removeItem(at:temporary); replyHandler(nil,error.localizedDescription) }
            return
        }
        func openGTRead(_ url: URL, makeReference: Bool) throws -> [String:Any] {
            let scoped = url.startAccessingSecurityScopedResource()
            do {
                let values = try url.resourceValues(forKeys:[.fileSizeKey,.contentModificationDateKey,.isRegularFileKey])
                guard values.isRegularFile == true, url.pathExtension.lowercased() == "json" else {
                    throw NSError(domain:"Tabula.GT",code:7,userInfo:[NSLocalizedDescriptionKey:"Choisissez un fichier JSON local."])
                }
                let size = values.fileSize ?? 0
                var reference: [String:Any] = ["name":url.lastPathComponent,"size":size]
                if let modified = values.contentModificationDate { reference["modified"] = modified.timeIntervalSince1970 }
                if makeReference, let bookmark = (try? url.bookmarkData(options:[.withSecurityScope],includingResourceValuesForKeys:nil,relativeTo:nil)) ?? (try? url.bookmarkData(options:[.minimalBookmark],includingResourceValuesForKeys:nil,relativeTo:nil)) {
                    reference["bookmark"] = bookmark.base64EncodedString()
                }
                let file = try FileHandle(forReadingFrom:url)
                let id = UUID().uuidString
                gtReads[id] = GTRead(file:file,url:url,scoped:scoped)
                return ["id":id,"name":url.lastPathComponent,"textChunks":true,"nativeJSON":true,"size":size,"reference":reference]
            } catch {
                if scoped { url.stopAccessingSecurityScopedResource() }
                throw error
            }
        }
        if op == "openGTReference" {
            guard let reference = body["reference"] as? [String:Any], let name = reference["name"] as? String,
                  let size = reference["size"] as? Int, let encoded = reference["bookmark"] as? String,
                  encoded.count < 262144, let data = Data(base64Encoded:encoded) else { replyHandler(["cancelled":true],nil); return }
            do {
                var stale = false
                let url = try (try? URL(resolvingBookmarkData:data,options:[.withSecurityScope,.withoutUI,.withoutMounting],relativeTo:nil,bookmarkDataIsStale:&stale))
                    ?? URL(resolvingBookmarkData:data,options:[.withoutUI,.withoutMounting],relativeTo:nil,bookmarkDataIsStale:&stale)
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                let values = try url.resourceValues(forKeys:[.fileSizeKey,.contentModificationDateKey])
                guard url.lastPathComponent == name, values.fileSize == size,
                      reference["modified"] == nil || values.contentModificationDate?.timeIntervalSince1970 == (reference["modified"] as? Double) else {
                    replyHandler(["cancelled":true],nil);return
                }
                replyHandler(try openGTRead(url,makeReference:true),nil)
            } catch { replyHandler(["cancelled":true],nil) }
            return
        }
        if op == "chooseGTRead" {
            let panel = NSOpenPanel(); panel.canChooseFiles = true; panel.canChooseDirectories = false; panel.allowsMultipleSelection = false; panel.allowedFileTypes = ["json"]
            panel.beginSheetModal(for: path == "/cross.html" ? (NSApp.keyWindow ?? window) : window) { response in
                guard response == .OK, let url = panel.url else { replyHandler(["cancelled":true],nil); return }
                do { replyHandler(try openGTRead(url,makeReference:true),nil) }
                catch { replyHandler(nil,"Impossible d’ouvrir le fichier JSON : " + error.localizedDescription) }
            }; return
        }
        if op == "beginNativeGT" {
            guard let fileID=body["fileID"] as? String,let read=gtReads[fileID],
                  let start=body["start"] as? UInt64,let end=body["end"] as? UInt64,start<=end,
                  let mode=body["mode"] as? String else {replyHandler(nil,"Fichier GT fermé ou plage invalide.");return}
            var st=stat();guard fstat(read.file.fileDescriptor,&st)==0,end<=UInt64(st.st_size) else {replyHandler(nil,"Plage GT hors du fichier.");return}
            let input=dup(read.file.fileDescriptor);guard input>=0 else {replyHandler(nil,"Impossible d’ouvrir le lecteur GT.");return}
            gtReadQueue.async {defer {Darwin.close(input)}
                do {let result=try self.gtReader.begin(fd:input,start:start,end:end,mode:mode,learning:body["learning"] as? Bool ?? false);DispatchQueue.main.async {replyHandler(result,nil)}}
                catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            };return
        }
        if op == "nextNativeGT" || op == "endNativeGT" {
            guard let id=body["id"] as? String else {replyHandler(nil,"Session GT manquante.");return}
            gtReadQueue.async {
                do {let result:[String:Any];if op=="nextNativeGT" {result=try self.gtReader.next(id)}else {self.gtReader.close(id);result=["ok":true]};DispatchQueue.main.async {replyHandler(result,nil)}}
                catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            };return
        }
        if op == "readGTChunk" || op == "readGTTextChunk" || op == "closeGTRead" {
            guard let id = body["id"] as? String, let read = gtReads[id] else { replyHandler(nil,"Lecture GT fermée ou inconnue."); return }
            do {
                if op == "readGTTextChunk" {
                    if let offset = body["offset"] as? NSNumber { try read.file.seek(toOffset:offset.uint64Value) }
                    let length = min(1048576,max(1,(body["length"] as? Int) ?? 1048576))
                    var data = try read.file.read(upToCount:length) ?? Data()
                    // Finish a UTF-8 scalar crossing the block boundary (max 3 bytes).
                    var text = String(data:data,encoding:.utf8)
                    if text == nil { for _ in 0..<3 { guard let extra = try read.file.read(upToCount:1), !extra.isEmpty else { break }; data.append(extra); text = String(data:data,encoding:.utf8); if text != nil { break } } }
                    guard let text else { throw NSError(domain:"Tabula.GT",code:6,userInfo:[NSLocalizedDescriptionKey:"Texte GT UTF-8 invalide."]) }
                    replyHandler(["text":text,"bytes":data.count,"done":data.isEmpty],nil)
                }
                else if op == "readGTChunk" { if let offset = body["offset"] as? NSNumber { try read.file.seek(toOffset:offset.uint64Value) }; let length = min(1048576,max(1,(body["length"] as? Int) ?? 65536)); let data = try read.file.read(upToCount:length) ?? Data(); replyHandler(["data":data.base64EncodedString(),"done":data.isEmpty],nil) }
                else { try read.file.close(); if read.scoped { read.url.stopAccessingSecurityScopedResource() }; gtReads.removeValue(forKey:id); replyHandler(["ok":true],nil) }
            } catch { try? read.file.close(); if read.scoped { read.url.stopAccessingSecurityScopedResource() }; gtReads.removeValue(forKey:id); replyHandler(nil,"Lecture du fichier GT impossible : " + error.localizedDescription) }; return
        }
        if op == "begin" {
            let panel = NSSavePanel(); panel.nameFieldStringValue = (body["name"] as? String).map { URL(fileURLWithPath:$0).lastPathComponent } ?? "tabula-GT.json"; panel.canCreateDirectories = true
            panel.beginSheetModal(for: window) { response in
                guard response == .OK, let url = panel.url else { replyHandler(["cancelled":true],nil); return }
                do {
                    let id = UUID().uuidString
                    let temporary = url.deletingLastPathComponent().appendingPathComponent("." + url.lastPathComponent + "." + id + ".partial")
                    guard FileManager.default.createFile(atPath:temporary.path,contents:nil) else { throw NSError(domain:"Tabula.GT",code:1) }
                    let file = try FileHandle(forWritingTo:temporary)
                    self.gtFiles[id] = GTWrite(file:file,destination:url,temporary:temporary); replyHandler(["id":id],nil)
                } catch { replyHandler(nil,error.localizedDescription) }
            }
            return
        }
        guard let id = body["id"] as? String, let operation = gtFiles[id] else { replyHandler(nil,"Fichier GT fermé ou inconnu."); return }
        let file = operation.file
        do {
            switch op {
            case "append":
                guard let text = body["text"] as? String, let bytes = text.data(using:.utf8), bytes.count <= 262144 else { replyHandler(nil,"Bloc GT trop volumineux."); return }
                try file.write(contentsOf:bytes)
            case "close":
                if operation.logID != nil { try file.write(contentsOf:Data("]}".utf8)) }
                try file.synchronize(); try file.close()
                if FileManager.default.fileExists(atPath:operation.destination.path) { _ = try FileManager.default.replaceItemAt(operation.destination,withItemAt:operation.temporary) } else { try FileManager.default.moveItem(at:operation.temporary,to:operation.destination) }
                if let logID = operation.logID { gtLogs[logID]?.initialized = true }
                gtFiles.removeValue(forKey:id)
            case "abort":
                try file.close(); try? FileManager.default.removeItem(at:operation.temporary); gtFiles.removeValue(forKey:id)
            default: replyHandler(nil,"Opération GT inconnue."); return
            }
            replyHandler(["ok":true],nil)
        } catch { try? file.close(); try? FileManager.default.removeItem(at:operation.temporary); gtFiles.removeValue(forKey:id); replyHandler(nil,error.localizedDescription) }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let target = navigationAction.request.url, target.host == "127.0.0.1", ["/options.html", "/feature-external.html", "/benchmark-external.html", "/detached-window.html", "/tree-report.html"].contains(target.path) && target.port == 18766 else { return nil }
        let child = WKWebView(frame: .zero, configuration: configuration)
        child.navigationDelegate = self; child.uiDelegate = self
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: windowFeatures.width?.doubleValue ?? (target.path == "/options.html" ? 900 : 1250), height: windowFeatures.height?.doubleValue ?? 900), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        panel.title = target.path == "/benchmark-external.html" ? "TABULA AUGUSTODUNI — Courbes et matrices" : target.path == "/feature-external.html" ? "TABULA AUGUSTODUNI — Espace des caractéristiques" : "TABULA AUGUSTODUNI — Options"; panel.minSize = NSSize(width: 520, height: 500)
        if target.path == "/tree-report.html" {panel.title="TABULA AUGUSTODUNI — Affinement par arbres"};if target.path == "/detached-window.html" {panel.title="TABULA AUGUSTODUNI — Zones et outils"}
        panel.delegate = self; panel.isReleasedWhenClosed = false; panel.contentView = child; panel.center(); panel.makeKeyAndOrderFront(nil)
        optionsWindows.append(panel)
        return child
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        guard let panel=optionsWindows.first(where:{$0.contentView === webView}) else{return}
        webView.evaluateJavaScript("document.title") { title,_ in if let title=title as? String,!title.isEmpty {panel.title=title} }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel=NSOpenPanel();panel.canChooseDirectories=parameters.allowsDirectories;panel.canChooseFiles = !parameters.allowsDirectories;panel.allowsMultipleSelection=parameters.allowsMultipleSelection
        panel.beginSheetModal(for:webView.window ?? window){ result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webViewDidClose(_ webView: WKWebView) {
        if let panel = optionsWindows.first(where: { $0.contentView === webView }) { panel.close(); optionsWindows.removeAll(where: { $0 === panel }) }
    }
    func windowWillClose(_ notification: Notification) {
        guard let panel = notification.object as? NSWindow, optionsWindows.contains(where: { $0 === panel }) else { return }
        optionsWindows.removeAll(where: { $0 === panel })
        if let child = panel.contentView as? WKWebView { child.evaluateJavaScript("window.close()", completionHandler: nil) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){server?.listener?.cancel()}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        if action.shouldPerformDownload {decisionHandler(.download);return}
        guard let url=action.request.url else {decisionHandler(.cancel);return}
        decisionHandler(url.host == "127.0.0.1" || url.scheme == "blob" || url.scheme == "about" ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){download.delegate=self}
    func webView(_ webView:WKWebView,navigationResponse:WKNavigationResponse,didBecome download:WKDownload){download.delegate=self}
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void){
        let panel=NSSavePanel();panel.nameFieldStringValue=suggestedFilename
        panel.beginSheetModal(for:window){result in completionHandler(result == .OK ? panel.url : nil)}
    }
}
@main
struct TabulaMain {
    static func main() {
        let app=NSApplication.shared
        let delegate=AppDelegate()
        app.setActivationPolicy(.regular)
        app.delegate=delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
