#include "Compute.h"
#include "compute/Value.hpp"
using namespace tabula;
extern "C" void*tabula_job_create(){return new Job();}
extern "C" void tabula_job_run(void*ptr,const void*bytes,uint32_t size){auto&job=*static_cast<Job*>(ptr);try{job.state=1;job.check();auto q=parse(std::string(static_cast<const char*>(bytes),size));auto op=q["op"].str();V result;if(op=="geometry"||op=="fits"||op=="assembly"||op=="partition")result=geometry(q,job);else if(op=="icp")result=icpKernel(q,job);else if(op=="graph")result=graphKernel(q,job);else if(op=="contact")result=contactKernel(q,job);else if(op=="zones"||op=="groups"||op=="groupsPrepare"||op=="groupsSweep"||op=="overlapGeometry"||op=="automaticOverlap"||op=="links")result=zonesKernel(q,job);else if(op=="curves"||op=="elementary")result=curvesKernel(q,job);else throw std::runtime_error("Opération C++ inconnue");job.check();json(result,job.result);if(job.result.size()>128*1024*1024)throw std::runtime_error("Résultat natif trop volumineux");job.state.store(2,std::memory_order_release);}catch(const std::exception&e){job.error=e.what();job.result.clear();quote(job.error,job.result);job.state.store(3,std::memory_order_release);}}
extern "C" int tabula_job_state(void*p){return static_cast<Job*>(p)->state.load(std::memory_order_acquire);}
extern "C" void tabula_job_progress(void*p,uint64_t*d,uint64_t*t){auto&j=*static_cast<Job*>(p);*d=j.done;*t=j.total;}
extern "C" void tabula_job_cancel(void*p){static_cast<Job*>(p)->cancelled=true;}
extern "C" uint32_t tabula_job_read(void*p,uint32_t offset,void*out,uint32_t cap){auto&j=*static_cast<Job*>(p);if(j.state.load(std::memory_order_acquire)<2||offset>=j.result.size())return 0;uint32_t n=uint32_t(std::min<size_t>(cap,j.result.size()-offset));memcpy(out,j.result.data()+offset,n);return n;}
extern "C" void tabula_job_destroy(void*p){delete static_cast<Job*>(p);}

extern "C" double tabula_job_metric(void*p,uint64_t*used){auto&j=*static_cast<Job*>(p);*used=j.used;return j.metric;}
