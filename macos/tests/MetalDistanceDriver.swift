import Foundation
@main struct Driver {
 static func main() throws {
  let data=try Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1])),input=try JSONSerialization.jsonObject(with:data) as! [[String:Any]],gpu=try PredictionMetal();var output=[[String:Any]]()
  for config in input {
   let session=try gpu.handle(config),id=session["id"] as! String,start=DispatchTime.now().uptimeNanoseconds
   var result=try gpu.handle(["op":"batch","id":id,"start":0,"count":config["batchCount"] as! Int])
   result["wallMilliseconds"]=Double(DispatchTime.now().uptimeNanoseconds-start)/1e6;result["device"]=session["device"];result["case"]=config["case"]
   output.append(result);_ = try gpu.handle(["op":"release","id":id])
  }
  let result=try JSONSerialization.data(withJSONObject:output);try result.write(to:URL(fileURLWithPath:CommandLine.arguments[2]))
 }
}
