import Foundation
@main struct Driver {
 static func main() throws {
  let file=try FileHandle(forReadingFrom:URL(fileURLWithPath:CommandLine.arguments[1])),size=try file.seekToEnd(),engine=NativeGTReader()
  while let line=readLine(){do{
   let req=try JSONSerialization.jsonObject(with:Data(line.utf8)) as! [String:Any],op=req["op"] as? String ?? "";let result:[String:Any]
   switch op {
   case "chooseGTRead":result=["id":"fixture","name":URL(fileURLWithPath:CommandLine.arguments[1]).lastPathComponent,"size":size,"nativeJSON":true,"textChunks":true]
   case "readGTTextChunk":
    try file.seek(toOffset:(req["offset"] as! NSNumber).uint64Value)
    var data=try file.read(upToCount:req["length"] as! Int) ?? Data(),text=String(data:data,encoding:.utf8)
    if text==nil {for _ in 0..<3 {guard let extra=try file.read(upToCount:1),!extra.isEmpty else {break};data.append(extra);text=String(data:data,encoding:.utf8);if text != nil {break}}}
    guard let text=text else {throw NSError(domain:"test",code:2)};result=["text":text,"bytes":data.count]
   case "beginNativeGT":result=try engine.begin(fd:file.fileDescriptor,start:(req["start"] as! NSNumber).uint64Value,end:(req["end"] as! NSNumber).uint64Value,mode:req["mode"] as! String,learning:req["learning"] as? Bool ?? false)
   case "nextNativeGT":result=try engine.next(req["id"] as! String)
   case "endNativeGT":engine.close(req["id"] as! String);result=["ok":true]
   case "closeGTRead":result=["ok":true]
   default:throw NSError(domain:"test",code:1,userInfo:[NSLocalizedDescriptionKey:"Unexpected raw read: "+op])
   }
   let data=try JSONSerialization.data(withJSONObject:result,options:[.sortedKeys]);print(String(decoding:data,as:UTF8.self));fflush(stdout)
  }catch{let data=try! JSONSerialization.data(withJSONObject:["error":error.localizedDescription]);print(String(decoding:data,as:UTF8.self));fflush(stdout)}}
 }
}
