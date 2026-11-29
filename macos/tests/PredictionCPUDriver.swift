import Foundation
@main struct Driver {
 static func main(){let engine=PredictionCPU();while let line=readLine(){do{guard let d=line.data(using:.utf8),let request=try JSONSerialization.jsonObject(with:d) as? [String:Any] else {throw NSError(domain:"test",code:1)};let r=try engine.handle(request),out=try JSONSerialization.data(withJSONObject:r,options:[.sortedKeys]);print(String(decoding:out,as:UTF8.self));fflush(stdout)}catch{let out=try! JSONSerialization.data(withJSONObject:["error":error.localizedDescription]);print(String(decoding:out,as:UTF8.self));fflush(stdout)}}}
}
