import Foundation
@main struct Driver {
 static func main() throws {
  let gpu=try PredictionMetal()
  while let line=readLine(){
   do{let body=try JSONSerialization.jsonObject(with:Data(line.utf8)) as! [String:Any],result=try gpu.handle(body),data=try JSONSerialization.data(withJSONObject:["result":result],options:[.withoutEscapingSlashes]);print(String(decoding:data,as:UTF8.self))}
   catch{let data=try JSONSerialization.data(withJSONObject:["error":error.localizedDescription]);print(String(decoding:data,as:UTF8.self))}
   fflush(stdout)
  }
 }
}
