import Foundation

final class NativeGTReader {
    struct Session {let pointer:UnsafeMutableRawPointer;let end:UInt64}
    var sessions=[String:Session]()
    var scratch=[UInt8](repeating:0,count:16*1024*1024)
    deinit {for s in sessions.values {tabula_gt_close(s.pointer)}}
    func begin(fd:Int32,start:UInt64,end:UInt64,mode:String,learning:Bool) throws -> [String:Any] {
        guard start<=end,let code=["index":0,"bank":1,"detail":2,"raw":3][mode],sessions.count<8 else {throw failure("Paramètres du lecteur GT natif invalides.")}
        var error=[CChar](repeating:0,count:2048)
        guard let p=tabula_gt_open(fd,start,end,Int32(code),learning ? 1:0,&error,UInt32(error.count)) else {throw failure(String(cString:error))}
        let id=UUID().uuidString;sessions[id]=Session(pointer:p,end:end);return ["id":id]
    }
    func next(_ id:String) throws -> [String:Any] {
        guard let session=sessions[id] else {throw failure("Session de lecture GT terminée.")}
        var written:UInt32=0,offset:UInt64=0,done:Int32=0,error=[CChar](repeating:0,count:2048)
        let ok=scratch.withUnsafeMutableBytes {tabula_gt_next(session.pointer,$0.baseAddress,UInt32($0.count),&written,&offset,&done,&error,UInt32(error.count))}
        guard ok==1 else {close(id);throw failure(String(cString:error))}
        let data=scratch.withUnsafeBytes {Data($0.prefix(Int(written)))}
        let result:[String:Any]=["data":data.base64EncodedString(),"offset":offset,"done":done==1]
        if done==1 {close(id)}
        return result
    }
    func close(_ id:String){if let s=sessions.removeValue(forKey:id){tabula_gt_close(s.pointer)}}
    func failure(_ text:String)->NSError {NSError(domain:"Tabula.GT.CPP",code:1,userInfo:[NSLocalizedDescriptionKey:text])}
}
