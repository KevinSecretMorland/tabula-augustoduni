import Foundation
final class NativeCompute {
 final class Task {let pointer:UnsafeMutableRawPointer;var input=Data();var running=false;init(){pointer=tabula_job_create()!};deinit{tabula_job_destroy(pointer)}}
 private let lock=NSLock();private var tasks=[String:Task]();private var running=0
 private let workers=OperationQueue()
 init(){workers.maxConcurrentOperationCount=2;workers.qualityOfService = .userInitiated}
 func handle(_ body:[String:Any]) throws -> [String:Any] {
  lock.lock();defer{lock.unlock()}
  let op=body["op"] as? String ?? ""
  if op=="begin" {guard tasks.count<8 else{throw failure("Trop de tâches natives simultanées")};let id=UUID().uuidString;tasks[id]=Task();return ["id":id]}
  guard let id=body["id"] as? String,let task=tasks[id] else{throw failure("Tâche native terminée")}
  switch op {
  case "upload":
   guard !task.running,let text=body["data"] as? String,let data=Data(base64Encoded:text),data.count<=1048576,task.input.count+data.count<=128*1048576,let offset=body["offset"] as? Int,offset==task.input.count else{throw failure("Bloc de calcul natif invalide")}
   task.input.append(data);return ["bytes":task.input.count]
  case "run":
   guard !task.running else{throw failure("Un calcul natif est déjà en cours")};task.running=true;running+=1
   let operation=BlockOperation {
    task.input.withUnsafeBytes{tabula_job_run(task.pointer,$0.baseAddress,UInt32($0.count))};task.input.removeAll()
    self.lock.lock();self.running-=1;self.lock.unlock()
   };operation.queuePriority=(body["priority"] as? Int ?? 0)>0 ? .veryHigh:.normal;workers.addOperation(operation);return ["ok":true]
  case "status":
   var done:UInt64=0,total:UInt64=1;tabula_job_progress(task.pointer,&done,&total);var used:UInt64=0;let metric=tabula_job_metric(task.pointer,&used);return ["state":tabula_job_state(task.pointer),"done":done,"total":total,"rms":metric.isFinite ? metric as Any:NSNull(),"used":used]
  case "result":
   guard tabula_job_state(task.pointer)>=2,let offset=body["offset"] as? UInt32 else{throw failure("Résultat natif indisponible")}
   var bytes=[UInt8](repeating:0,count:1048576);let count=bytes.withUnsafeMutableBytes{tabula_job_read(task.pointer,offset,$0.baseAddress,UInt32($0.count))};return ["data":Data(bytes.prefix(Int(count))).base64EncodedString(),"bytes":count]
  case "release":tabula_job_cancel(task.pointer);tasks.removeValue(forKey:id);return ["ok":true]
  default:throw failure("Opération de calcul native inconnue")
  }
 }
 func failure(_ text:String)->NSError{NSError(domain:"Tabula.Compute",code:1,userInfo:[NSLocalizedDescriptionKey:text])}
}
