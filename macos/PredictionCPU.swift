import Foundation

// C++ owns compact double tables and the exact k-NN index. Uploads and output
// are bounded in-memory blocks; no file or cache is created.
final class PredictionCPU {
    var id = ""
    var config = [String:Any]()
    var uploads = [String:Data]()
    var pointer: UnsafeMutableRawPointer?
    deinit { if let p=pointer { tabula_cpu_destroy(p) } }
    func failure(_ text:String)->NSError { NSError(domain:"Tabula.CPU",code:1,userInfo:[NSLocalizedDescriptionKey:text]) }
    func clear() { if let p=pointer { tabula_cpu_destroy(p) };pointer=nil;uploads.removeAll();config.removeAll();id="" }
    func expected(_ key:String)->Int {
        let layers=config["layers"] as? Int ?? 0,n=config["modelCount"] as? Int ?? 0
        switch key {case "a":return (config["aCount"] as? Int ?? 0)*layers*8*8
        case "b":return (config["bCount"] as? Int ?? 0)*layers*8*8
        case "points":return n*3*8
        case "values":return n*8
        default:return -1}
    }
    func handle(_ body:[String:Any]) throws -> [String:Any] {
        let op=body["op"] as? String ?? ""
        if op=="begin" {
            let distanceOnly=body["distanceOnly"] as? Bool ?? false
            guard let ac=body["aCount"] as? Int,let bc=body["bCount"] as? Int,let layers=body["layers"] as? Int,
                  ac>0,bc>0,ac<=10000000,bc<=10000000,layers>0,layers<=512,
                  let n=body["modelCount"] as? Int,n>=0,n<=10000000,(distanceOnly || n>=2),
                  let k=body["k"] as? Int,k>=0,k<=50,k<=n,(distanceOnly || k>0),
                  let gm=body["globalMethod"] as? UInt32,gm<=4,
                  let methods=body["methods"] as? [UInt32],methods.count==3,methods.allSatisfy({$0<=14})
            else {throw failure("Configuration C++ incompatible.")}
            let total=(ac+bc)*layers*64+n*32
            guard total<=512*1024*1024 else {throw failure("Tables C++ trop volumineuses : conservation du moteur actuel.")}
            clear();id=UUID().uuidString;config=body
            return ["id":id,"device":"C++ · CPU parallèle"]
        }
        guard let own=body["id"] as? String,own==id,!id.isEmpty else {throw failure("Session C++ terminée.")}
        if op=="upload" {
            guard pointer==nil,let key=body["key"] as? String,expected(key)>0,
                  let text=body["data"] as? String,text.utf8.count<=1400000,
                  let data=Data(base64Encoded:text),!data.isEmpty,data.count<=1048576,
                  let offset=body["offset"] as? Int,offset==(uploads[key]?.count ?? 0),offset+data.count<=expected(key)
            else {throw failure("Bloc C++ incomplet ou hors limites.")}
            uploads[key,default:Data()].append(data);return ["bytes":offset+data.count]
        }
        if op=="finish" {
            guard pointer==nil, ((config["distanceOnly"] as? Bool ?? false) ? ["a","b"]:["a","b","points","values"]).allSatisfy({uploads[$0]?.count==expected($0)}),
                  let scales=config["scales"] as? [Double],scales.count==8,
                  let inverse=config["inverse"] as? [Double],inverse.count==48,
                  let mean=config["mean"] as? [Double],mean.count==3,
                  let std=config["std"] as? [Double],std.count==3,
                  let weights=config["weights"] as? [Double],weights.count==3
            else {throw failure("Tables C++ incomplètes.")}
            let p=uploads["a"]!.withUnsafeBytes { a in uploads["b"]!.withUnsafeBytes { b in
                tabula_cpu_create(a.baseAddress,b.baseAddress,UInt32(config["aCount"] as! Int),UInt32(config["bCount"] as! Int),UInt32(config["layers"] as! Int),scales,config["methods"] as! [UInt32],inverse,config["globalMethod"] as! UInt32)
            }}
            guard let p=p else {clear();throw failure("Initialisation du moteur C++ impossible.")}
            pointer=p;uploads.removeValue(forKey:"a");uploads.removeValue(forKey:"b")
            if config["distanceOnly"] as? Bool ?? false {
                guard tabula_cpu_options(p,weights,(config["anchored"] as? Bool ?? false) ? 1:0)==1 else {clear();throw failure("Pondérations C++ invalides.")}
                uploads.removeAll();return ["ready":true]
            }
            let valid=uploads["points"]!.withUnsafeBytes { points in uploads["values"]!.withUnsafeBytes { values in
                tabula_cpu_model(p,points.baseAddress,values.baseAddress,UInt32(config["modelCount"] as! Int),UInt32(config["k"] as! Int),mean,std,weights,(config["bank"] as? Bool ?? false) ? 1:0)
            }}
            guard valid==1 else {clear();throw failure("Index C++ invalide.")}
            uploads.removeAll();return ["ready":true]
        }
        if op=="features" {
            guard let p=pointer,let start=body["start"] as? UInt64,let count=body["count"] as? Int,count>0,count<=65536 else {throw failure("Lot de distances C++ invalide.")}
            var output=[Float](repeating:0,count:count*4)
            let ok=output.withUnsafeMutableBufferPointer{tabula_cpu_features(p,start,UInt32(count),$0.baseAddress)}
            guard ok==1 else {throw failure("Distances C++ hors limites.")}
            return ["count":count,"data":output.withUnsafeBytes{Data($0).base64EncodedString()}]
        }
        if op=="search" {
            guard let p=pointer,let start=body["start"] as? UInt32,let count=body["count"] as? Int,count>0,count<=128,
                  let targetStart=body["targetStart"] as? UInt32,let targetCount=body["targetCount"] as? UInt32,targetCount>0,UInt64(count)*UInt64(targetCount)<=65536,
                  let k=body["k"] as? Int,k>0,k<=10 else {throw failure("Recherche C++ invalide.")}
            var output=[Double](repeating:0,count:count*k*6)
            let ok=output.withUnsafeMutableBufferPointer{tabula_cpu_search(p,start,UInt32(count),targetStart,targetCount,UInt32(k),$0.baseAddress)}
            guard ok==1 else {throw failure("Recherche C++ hors limites.")}
            return ["count":count,"data":output.withUnsafeBytes{Data($0).base64EncodedString()}]
        }
        if op=="batch" {
            guard let p=pointer,let start=body["start"] as? UInt64,let count=body["count"] as? Int,count>0,count<=65536 else {throw failure("Lot C++ invalide.")}
            let began=Date.timeIntervalSinceReferenceDate
            var scores=[Float](repeating:0,count:count)
            let diagnostics=body["groups"] as? Bool ?? false
            var groups=[Double](repeating:0,count:diagnostics ? count*3:0)
            let ok=groups.withUnsafeMutableBufferPointer{g in scores.withUnsafeMutableBufferPointer{s in tabula_cpu_batch(p,start,UInt32(count),diagnostics ? g.baseAddress:nil,s.baseAddress)}}
            guard ok==1 else {throw failure("Calcul C++ hors limites.")}
            var result:[String:Any] = ["count":count,"data":scores.withUnsafeBytes{Data($0).base64EncodedString()},"milliseconds":(Date.timeIntervalSinceReferenceDate-began)*1000]
            if diagnostics {result["groups"]=groups.withUnsafeBytes{Data($0).base64EncodedString()}}
            return result
        }
        if op=="release" {clear();return ["ok":true]}
        throw failure("Opération C++ inconnue.")
    }
}
