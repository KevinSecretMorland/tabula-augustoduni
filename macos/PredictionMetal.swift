import Foundation
import Metal

// GPU memory contains only the two compact descriptor tables and one bounded
// output batch. This bridge never writes point clouds or predictions to disk.
final class PredictionMetal {
    struct Session {
        let a: MTLBuffer, b: MTLBuffer, scales: MTLBuffer, methods: MTLBuffer, inverse: MTLBuffer
        let aCount: UInt32, bCount: UInt32, layers: UInt32, globalMethod: UInt32
    }
    let device: MTLDevice
    let queue: MTLCommandQueue
    let pipeline: MTLComputePipelineState
    var sessions = [String:Session]()
    init() throws {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { throw Self.failure("Metal indisponible : calcul CPU.") }
        self.device=device; self.queue=queue
        let options=MTLCompileOptions(); options.fastMathEnabled=false
        let library=try device.makeLibrary(source:Self.shader,options:options)
        guard let function=library.makeFunction(name:"patchDistances") else { throw Self.failure("Noyau Metal introuvable.") }
        pipeline=try device.makeComputePipelineState(function:function)
    }
    static func failure(_ text:String)->NSError { NSError(domain:"Tabula.GPU",code:1,userInfo:[NSLocalizedDescriptionKey:text]) }
    func handle(_ body:[String:Any]) throws -> [String:Any] {
        switch body["op"] as? String {
        case "info": return ["available":true,"device":device.name]
        case "prepare":
            guard let ac=body["aCount"] as? Int, let bc=body["bCount"] as? Int, let layers=body["layers"] as? Int,
                  ac>0, bc>0, layers>0, layers<=512, ac<=Int(UInt32.max)/bc,
                  let global=body["globalMethod"] as? Int, (0...4).contains(global),
                  let methods=body["methods"] as? [UInt32], methods.count==3, methods.allSatisfy({$0<=13}),
                  let scaleNumbers=body["scales"] as? [Double], scaleNumbers.count==8, scaleNumbers.allSatisfy({$0.isFinite && $0>0 && Float($0).isFinite && Float($0)>0}),
                  let invNumbers=body["inverse"] as? [Double], invNumbers.count==48, invNumbers.allSatisfy({$0.isFinite && Float($0).isFinite})
            else { throw Self.failure("Paramètres GPU incompatibles.") }
            func table(_ key:String,_ count:Int) throws -> MTLBuffer {
                let size=count*layers*8*4
                guard size<=256*1024*1024, size<=device.maxBufferLength,
                      let text=body[key] as? String, let data=Data(base64Encoded:text),data.count==size else { throw Self.failure("Table GPU trop volumineuse ou incomplète.") }
                let finite=data.withUnsafeBytes { bytes in bytes.bindMemory(to:Float.self).allSatisfy{$0.isFinite} }
                guard finite else { throw Self.failure("Valeurs non finies dans la table GPU.") }
                guard let buffer=data.withUnsafeBytes({p in device.makeBuffer(bytes:p.baseAddress!,length:size,options:.storageModeShared)}) else { throw Self.failure("Mémoire GPU insuffisante.") };return buffer
            }
            func buffer<T>(_ values:[T]) throws -> MTLBuffer { guard let result=values.withUnsafeBytes({p in device.makeBuffer(bytes:p.baseAddress!,length:p.count,options:.storageModeShared)}) else { throw Self.failure("Mémoire GPU insuffisante.") };return result }
            let session=try Session(a:table("a",ac),b:table("b",bc),scales:buffer(scaleNumbers.map(Float.init)),methods:buffer(methods),inverse:buffer(invNumbers.map(Float.init)),aCount:UInt32(ac),bCount:UInt32(bc),layers:UInt32(layers),globalMethod:UInt32(global))
            let id=UUID().uuidString;sessions.removeAll();sessions[id]=session;return ["id":id,"device":device.name]
        case "batch":
            guard let id=body["id"] as? String,let s=sessions[id],let start=body["start"] as? Int,let count=body["count"] as? Int,start>=0,count>0,count<=65536,start+count<=Int(s.aCount)*Int(s.bCount) else { throw Self.failure("Lot GPU invalide ou session terminée.") }
            guard let output=device.makeBuffer(length:count*3*4,options:.storageModeShared),let command=queue.makeCommandBuffer(),let encoder=command.makeComputeCommandEncoder() else { throw Self.failure("Impossible de préparer le lot GPU.") }
            let parameters:[UInt32]=[s.aCount,s.bCount,s.layers,UInt32(start),UInt32(count),s.globalMethod]
            encoder.setComputePipelineState(pipeline)
            for (i,buffer) in [s.a,s.b,s.scales,s.methods,s.inverse,output].enumerated(){encoder.setBuffer(buffer,offset:0,index:i)}
            parameters.withUnsafeBytes{p in encoder.setBytes(p.baseAddress!,length:p.count,index:6)}
            let width=min(128,pipeline.maxTotalThreadsPerThreadgroup)
            encoder.dispatchThreads(MTLSize(width:count,height:1,depth:1),threadsPerThreadgroup:MTLSize(width:width,height:1,depth:1));encoder.endEncoding();command.commit();command.waitUntilCompleted()
            if let error=command.error { throw error }
            let data=Data(bytes:output.contents(),count:count*3*4)
            return ["data":data.base64EncodedString(),"count":count,"gpuMilliseconds":max(0,(command.gpuEndTime-command.gpuStartTime)*1000)]
        case "release": if let id=body["id"] as? String {sessions.removeValue(forKey:id)};return ["ok":true]
        default: throw Self.failure("Opération GPU inconnue.")
        }
    }
    static let shader = """
    #include <metal_stdlib>
    using namespace metal;
    float stableLog1p(float x){return x<0.001f?x-x*x/2+x*x*x/3:log(1+x);}
    float stableOneMinusExp(float x){return x<0.001f?x-x*x/2+x*x*x/6:1-exp(-x);}
    float family(thread float *r,uint n,uint method,device const float *inverse) {
        float sum=0,m=0;
        if(method==3){for(uint i=0;i<n;i++)for(uint j=0;j<n;j++)sum+=r[i]*inverse[i*4+j]*r[j];return sqrt(max(0.0f,sum)/float(n));}
        if(method==6 || method==7){for(uint i=0;i<n;i++)m=max(m,abs(r[i]));if(m==0)return 0;float p=method==6?3.0f:4.0f;for(uint i=0;i<n;i++)sum+=pow(abs(r[i])/m,p);return m*pow(sum/float(n),1.0f/p);}
        for(uint i=0;i<n;i++){
            float x=abs(r[i]);
            switch(method){
                case 1: sum+=x;break;
                case 2: sum+=x>1?2*x-1:x*x;break;
                case 5: m=max(m,x);break;
                case 8: sum+=x>1e10f?2*(x-1):2*x*(x/(sqrt(1+x*x)+1));break;
                case 9: sum+=x>1?2*log(x)+stableLog1p(1/(x*x)):stableLog1p(x*x);break;
                case 10: sum+=x<0.1f?x*x*(1-x*x/6+2*x*x*x*x/45):2*(x+log(1+exp(-2*x))-log(2.0f));break;
                case 11: sum+=stableOneMinusExp(x*x);break;
                case 12: sum+=x>1?1/(1+1/(x*x)):x*x/(1+x*x);break;
                default: sum+=x*x;break;
            }
        }
        if(method==1)return sum/float(n);if(method==4)return sqrt(sum);if(method==5)return m;
        return sqrt(max(0.0f,sum)/float(n));
    }
    kernel void patchDistances(device const float *a [[buffer(0)]],device const float *b [[buffer(1)]],device const float *scales [[buffer(2)]],device const uint *methods [[buffer(3)]],device const float *inverse [[buffer(4)]],device float *output [[buffer(5)]],constant uint *p [[buffer(6)]],uint tid [[thread_position_in_grid]]){
        if(tid>=p[4])return;uint pair=p[3]+tid,ai=pair/p[1],bi=pair%p[1],layers=p[2],global=p[5];
        for(uint g=0;g<3;g++){
            uint method=global==0?methods[g]:(global==2?1:(global==3?2:0));float accumulated=0;
            for(uint l=0;l<layers;l++){
                uint ao=(ai*layers+l)*8,bo=(bi*layers+l)*8,n=g==0?2:(g==1?1:4);float r[4];float value=0;
                if(method==13){
                    uint begin=g==2?6:(g==0?0:2);float av0=a[ao+begin],bv0=b[bo+begin]*((begin==0||begin==2||begin>=6)?-1.0f:1.0f),av1=g==1?0:a[ao+begin+1],bv1=g==1?0:b[bo+begin+1]*((begin+1==0||begin+1==2||begin+1>=6)?-1.0f:1.0f);
                    float ma=max(abs(av0),abs(av1)),mb=max(abs(bv0),abs(bv1));
                    if(ma==0||mb==0)value=ma==mb?0:M_PI_F/2;
                    else{av0/=ma;av1/=ma;bv0/=mb;bv1/=mb;value=atan2(abs(av0*bv1-av1*bv0),av0*bv0+av1*bv1);}
                }else{
                    for(uint i=0;i<n;i++){uint d=g==0?i:(g==1?2:4+i);r[i]=(a[ao+d]-b[bo+d]*((d==0||d==2||d>=6)?-1.0f:1.0f))/scales[d];}
                    value=family(r,n,method,inverse+g*16);
                }
                if(global==4)accumulated=max(accumulated,value);else accumulated+=global==2?value:value*value;
            }
            output[tid*3+g]=global==4?accumulated:(global==2?accumulated/float(layers):sqrt(accumulated/float(layers)));
        }
    }
    """
}
