#include "PredictionCPU.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <memory>
#include <cstring>
#include <numeric>
#include <vector>
#include <dispatch/dispatch.h>
namespace {
struct Node {int left=-1,right=-1,axis=0;};
struct Session {
 std::vector<double>a,b,points,values; std::vector<Node>tree;
 uint32_t ac,bc,layers,global;std::array<double,8>scales;std::array<double,48>inverse;std::array<uint32_t,3>methods;
 bool anchored=false;
 std::array<double,3>mean{},std{},weights{1,1,1}; int root=-1;uint32_t k=0;bool bank=false;double positive=0,negative=0;
 int build(std::vector<int>&ids,int lo,int hi,int depth){if(lo>=hi)return -1;const int axis=depth%3,mid=bank?(lo+hi-1)/2:(lo+hi)/2;std::nth_element(ids.begin()+lo,ids.begin()+mid,ids.begin()+hi,[&](int i,int j){double x=points[i*3+axis],y=points[j*3+axis];return x<y||(x==y&&i<j);});const int id=ids[mid];tree[id].axis=axis;tree[id].left=build(ids,lo,mid,depth+1);tree[id].right=build(ids,mid+1,hi,depth+1);return id;}
 double family(const double*r,int n,uint32_t method,int g)const{
  double sum=0,max=0;
  if(method==3){for(int i=0;i<n;i++)for(int j=0;j<n;j++)sum+=r[i]*inverse[g*16+i*4+j]*r[j];return std::sqrt(std::max(0.,sum)/n);}
  if(method==4){double norm=0;for(int i=0;i<n;i++)norm=std::hypot(norm,r[i]);return norm;}
  if(method==6||method==7){for(int i=0;i<n;i++)max=std::max(max,std::abs(r[i]));if(!max)return 0;int p=method==6?3:4;for(int i=0;i<n;i++)sum+=std::pow(std::abs(r[i])/max,p);return max*std::pow(sum/n,1./p);}
  for(int i=0;i<n;i++){double x=std::abs(r[i]);switch(method){
   case 1:sum+=x;break;case 2:sum+=x>1?2*x-1:x*x;break;case 5:max=std::max(max,x);break;
   case 8:sum+=2*x*(x/(std::hypot(1.,x)+1));break;
   case 9:sum+=x>1?2*std::log(x)+std::log1p((1/x)*(1/x)):std::log1p(x*x);break;
   case 10:sum+=2*(x<1e-4?x*x/2:x+std::log1p(std::exp(-2*x))-std::log(2.));break;
   case 11:sum-=std::expm1(-x*x);break;
   case 12:sum+=x>1?1/(1+(1/x)*(1/x)):x*x/(1+x*x);break;
   default:sum+=x*x;break;}}
  if(method==5)return max;if(method==1)return sum/n;return std::sqrt(sum/n);
 }
 double dtw(uint64_t ai,uint64_t bi,int g)const{
  const int n=g==0?2:g==1?1:4,first=anchored?1:0;
  auto cost=[&](uint32_t i,uint32_t j){double sum=0;for(int t=0;t<n;t++){int d=g==0?t:g==1?2:4+t;double x=a[(ai*layers+i)*8+d]/scales[d],y=b[(bi*layers+j)*8+d]*((d==0||d==2||d>=6)?-1:1)/scales[d];sum+=(x-y)*(x-y);}return sum/n;};
  const double anchor=anchored?cost(0,0):0;const uint32_t size=layers-first;if(!size)return std::sqrt(anchor);
  std::vector<double>prev(size+1,INFINITY),cur(size+1);std::vector<uint32_t>len(size+1,0),next(size+1);prev[0]=0;
  for(uint32_t i=0;i<size;i++){std::fill(cur.begin(),cur.end(),INFINITY);std::fill(next.begin(),next.end(),0);for(uint32_t j=1;j<=size;j++){double v=prev[j-1];uint32_t l=len[j-1];if(prev[j]<v){v=prev[j];l=len[j];}if(cur[j-1]<v){v=cur[j-1];l=next[j-1];}cur[j]=v+cost(i+first,j-1+first);next[j]=l+1;}prev.swap(cur);len.swap(next);}
  const double distance=std::sqrt(prev[size]/len[size]);return anchored?std::sqrt((anchor+size*distance*distance)/(size+1)):distance;
 }
 double combine(const double*g)const{double sum=0,w=weights[0]+weights[1]+weights[2];for(int d=0;d<3;d++)sum+=weights[d]*(global==2?g[d]:g[d]*g[d]);return global==2?sum/w:std::sqrt(sum/w);}
 void groups(uint64_t index,double*out,double*incompatibility=nullptr)const{
  uint64_t ai=index/bc,bi=index%bc;double worst=0;
  for(int g=0;g<3;g++){
   uint32_t method=global==0?methods[g]:global==2?1:global==3?2:0;double sum=0;
   if(method==14){out[g]=dtw(ai,bi,g);continue;}
   for(uint32_t l=0;l<layers;l++){
    const double*av=&a[(ai*layers+l)*8],*bv=&b[(bi*layers+l)*8];double value=0;
    if(method==13){int d=g==2?6:g==0?0:2;double x=av[d],u=-bv[d],y=g==1?0:av[d+1],v=g==1?0:bv[d+1]*(d+1>=6?-1:1);double na=std::hypot(x,y),nb=std::hypot(u,v);if(!na||!nb)value=na==nb?0:std::acos(-1.)/2;else {double dot=(x/na)*(u/nb)+(y/na)*(v/nb);if(std::abs(1-dot)<1e-14)dot=1;value=std::acos(std::clamp(dot,-1.,1.));}}
    else {double r[4];int n=g==0?2:g==1?1:4;for(int i=0;i<n;i++){int d=g==0?i:g==1?2:4+i;r[i]=(av[d]-bv[d]*((d==0||d==2||d>=6)?-1:1))/scales[d];}value=family(r,n,method,g);}
    if(global==4)sum=std::max(sum,value);else sum+=global==2?value:value*value;
   }
   out[g]=global==4?sum:global==2?sum/layers:std::sqrt(sum/layers);
  }
  if(incompatibility){
   if(global==4){for(uint32_t l=0;l<layers;l++){double layer[3];const double*av=&a[(ai*layers+l)*8],*bv=&b[(bi*layers+l)*8];for(int g=0;g<3;g++){double r[4];int n=g==0?2:g==1?1:4;for(int t=0;t<n;t++){int d=g==0?t:g==1?2:4+t;r[t]=(av[d]-bv[d]*((d==0||d==2||d>=6)?-1:1))/scales[d];}layer[g]=family(r,n,0,g);}worst=std::max(worst,combine(layer));}*incompatibility=worst;}
   else *incompatibility=combine(out);
  }
 }
 double rmsRanking(uint64_t index)const{
  const uint64_t ai=index/bc,bi=index%bc;double distance=0,w=weights[0]+weights[1]+weights[2];
  for(uint32_t l=0;l<layers;l++)for(int d=0;d<8;d++){if(d==3)continue;int g=d<2?0:d==2?1:2;if(weights[g]<=0)continue;double factor=std::sqrt(weights[g]/((g==0?2:g==1?1:4)*w*layers)),av=a[(ai*layers+l)*8+d]/scales[d]*factor,bv=b[(bi*layers+l)*8+d]*((d==0||d==2||d>=6)?-1:1)/scales[d]*factor;distance+=(bv-av)*(bv-av);}
  return distance;
 }
 struct Hit{double d;int id;};
 void nearest(int id,const double*q,Hit*hits,int&found)const{
  if(id<0)return;const auto &node=tree[id];const double*p=&points[id*3];double d=0;for(int g=0;g<3;g++)d+=(p[g]-q[g])*(p[g]-q[g]);
  int pos=found;if(found<int(k)&& (found==0||d>hits[found-1].d||(d==hits[found-1].d&&id>hits[found-1].id)))pos=found;
  else{pos=0;while(pos<found&&(hits[pos].d<d||(hits[pos].d==d&&hits[pos].id<id)))pos++;}
  if(pos<int(k)){for(int j=std::min(found,int(k)-1);j>pos;j--)hits[j]=hits[j-1];hits[pos]={d,id};if(found<int(k))found++;}
  double delta=q[node.axis]-p[node.axis];nearest(delta<0?node.left:node.right,q,hits,found);
  if(found<int(k)||(bank?delta*delta<hits[found-1].d:delta*delta<=hits[found-1].d))nearest(delta<0?node.right:node.left,q,hits,found);
 }
 double score(const double*g)const{
  double query[3];for(int d=0;d<3;d++)query[d]=((bank&&weights[d]<=0?0:g[d])-mean[d])/std[d];
  Hit hits[50];int found=0;nearest(root,query,hits,found);if(!found)return NAN;
  if(!bank&&hits[0].d<1e-16){double sum=0;int n=0;for(int i=0;i<found;i++)if(hits[i].d<1e-16&&std::isfinite(values[hits[i].id])){sum+=values[hits[i].id];n++;}if(n)return sum/n;}
  double width=std::max(hits[found-1].d,1e-12),p=0,q=0;
  for(int i=0;i<found;i++){double v=values[hits[i].id],w=std::exp(-hits[i].d/width);if(bank){if(v==1)p+=w/positive;else q+=w/negative;}else if(std::isfinite(v)){p+=w*v;q+=w;}}
  return bank?(p+q?p/(p+q):NAN):(q?p/q:NAN);
 }
};
}
extern "C" void *tabula_cpu_create(const void*a,const void*b,uint32_t ac,uint32_t bc,uint32_t layers,const double*scales,const uint32_t*methods,const double*inverse,uint32_t global){
 try{if(!ac||!bc||!layers||layers>512||global>4)return nullptr;auto s=std::make_unique<Session>();s->ac=ac;s->bc=bc;s->layers=layers;s->global=global;s->a.resize(uint64_t(ac)*layers*8);s->b.resize(uint64_t(bc)*layers*8);std::memcpy(s->a.data(),a,s->a.size()*8);std::memcpy(s->b.data(),b,s->b.size()*8);for(double x:s->a)if(!std::isfinite(x))return nullptr;for(double x:s->b)if(!std::isfinite(x))return nullptr;for(int i=0;i<8;i++){if(!std::isfinite(scales[i])||scales[i]<=0)return nullptr;s->scales[i]=scales[i];}for(int i=0;i<3;i++){if(methods[i]>14)return nullptr;s->methods[i]=methods[i];}for(int i=0;i<48;i++){if(!std::isfinite(inverse[i]))return nullptr;s->inverse[i]=inverse[i];}return s.release();}catch(...){return nullptr;}
}
extern "C" int tabula_cpu_model(void*ptr,const void*points,const void*values,uint32_t n,uint32_t k,const double*mean,const double*std,const double*weights,int bank){
 try{if(!ptr||n<2||n>10000000||!k||k>50||k>n)return 0;auto&s=*static_cast<Session*>(ptr);s.bank=bank!=0;s.k=k;s.points.resize(uint64_t(n)*3);s.values.resize(n);std::memcpy(s.points.data(),points,s.points.size()*8);std::memcpy(s.values.data(),values,s.values.size()*8);s.positive=s.negative=0;for(double x:s.points)if(!std::isfinite(x))return 0;for(double v:s.values){if(s.bank&&v!=0&&v!=1)return 0;if(v==1)s.positive++;else s.negative++;}if(s.bank&&(!s.positive||!s.negative))return 0;for(int d=0;d<3;d++){if(!std::isfinite(mean[d])||!std::isfinite(std[d])||std[d]<=0||!std::isfinite(weights[d]))return 0;s.mean[d]=mean[d];s.std[d]=std[d];s.weights[d]=weights[d];}s.tree.assign(n,{});std::vector<int>ids(n);std::iota(ids.begin(),ids.end(),0);s.root=s.build(ids,0,n,0);return 1;}catch(...){return 0;}
}
extern "C" int tabula_cpu_batch(void*ptr,uint64_t start,uint32_t count,double*groups,float*scores){
 if(!ptr||!count||count>65536)return 0;auto&s=*static_cast<Session*>(ptr);if(start>uint64_t(s.ac)*s.bc||count>uint64_t(s.ac)*s.bc-start||(scores&&s.root<0)||(!groups&&!scores))return 0;
 struct Work{const Session*s;uint64_t start;uint32_t count;double*groups;float*scores;}work{&s,start,count,groups,scores};
 dispatch_apply_f((count+255)/256,dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),&work,[](void*ctx,size_t chunk){auto&w=*static_cast<Work*>(ctx);for(uint32_t i=uint32_t(chunk)*256;i<std::min(w.count,uint32_t(chunk+1)*256);i++){double g[3];w.s->groups(w.start+i,g);if(w.groups)std::copy(g,g+3,w.groups+uint64_t(i)*3);if(w.scores)w.scores[i]=float(w.s->score(g));}});return 1;
}
extern "C" void tabula_cpu_destroy(void*ptr){delete static_cast<Session*>(ptr);}

extern "C" int tabula_cpu_options(void*ptr,const double*weights,int anchored){if(!ptr)return 0;auto&s=*static_cast<Session*>(ptr);double sum=0;for(int g=0;g<3;g++){if(!std::isfinite(weights[g])||weights[g]<0)return 0;sum+=weights[g];}if(sum<=0)return 0;std::copy(weights,weights+3,s.weights.begin());s.anchored=anchored!=0;return 1;}
extern "C" int tabula_cpu_features(void*ptr,uint64_t start,uint32_t count,float*out){
 if(!ptr||!out||!count||count>65536)return 0;auto&s=*static_cast<Session*>(ptr);if(start>uint64_t(s.ac)*s.bc||count>uint64_t(s.ac)*s.bc-start)return 0;
 struct Work{const Session*s;uint64_t start;uint32_t count;float*out;}work{&s,start,count,out};
 dispatch_apply_f((count+127)/128,dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),&work,[](void*ctx,size_t chunk){auto&w=*static_cast<Work*>(ctx);for(uint32_t i=uint32_t(chunk)*128;i<std::min(w.count,uint32_t(chunk+1)*128);i++){double g[3],inc;w.s->groups(w.start+i,g,&inc);for(int d=0;d<3;d++)w.out[i*4+d]=float(g[d]);w.out[i*4+3]=float(inc);}});return 1;
}
extern "C" int tabula_cpu_search(void*ptr,uint32_t sourceStart,uint32_t sourceCount,uint32_t targetStart,uint32_t targetCount,uint32_t k,double*out){
 if(!ptr||!out||!sourceCount||sourceCount>128||!targetCount||!k||k>10||uint64_t(sourceCount)*targetCount>65536)return 0;auto&s=*static_cast<Session*>(ptr);if(sourceStart>s.ac||sourceCount>s.ac-sourceStart||targetStart>s.bc||targetCount>s.bc-targetStart)return 0;
 struct Work{const Session*s;uint32_t start,count,bs,bc,k;double*out;}work{&s,sourceStart,sourceCount,targetStart,targetCount,k,out};
 dispatch_apply_f(sourceCount,dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),&work,[](void*ctx,size_t row){auto&w=*static_cast<Work*>(ctx);struct Item{double rank;uint32_t id;std::array<double,4>features;};std::vector<Item>best;best.reserve(w.k+1);
  for(uint32_t j=w.bs;j<w.bs+w.bc;j++){uint64_t index=uint64_t(w.start+row)*w.s->bc+j;double g[3],inc;double rank;if(w.s->global==1){rank=w.s->rmsRanking(index);if(best.size()==w.k&&(rank>best.back().rank||(rank==best.back().rank&&j>best.back().id)))continue;w.s->groups(index,g,&inc);}else{w.s->groups(index,g,&inc);rank=inc;}auto pos=std::lower_bound(best.begin(),best.end(),std::pair<double,uint32_t>{rank,j},[](const Item&i,const auto&key){return i.rank<key.first||(i.rank==key.first&&i.id<key.second);});if(size_t(pos-best.begin())>=w.k)continue;best.insert(pos,{rank,j,{g[0],g[1],g[2],inc}});if(best.size()>w.k)best.pop_back();}
  for(uint32_t n=0;n<w.k;n++){double*p=w.out+(row*w.k+n)*6;if(n>=best.size()){p[0]=-1;std::fill(p+1,p+6,INFINITY);}else {p[0]=best[n].id;std::copy(best[n].features.begin(),best[n].features.end(),p+1);p[5]=best[n].rank;}}
 });return 1;
}

extern "C" int tabula_cpu_elementary(const void*a,const void*b,uint32_t rows,uint32_t layers,const double*scales,const double*inverse,const double*weights,int anchored,double*output,int(*cancelled)(void*),void*context){
 uint32_t methods[3]={0,0,0};void*ptr=tabula_cpu_create(a,b,rows,rows,layers,scales,methods,inverse,0);if(!ptr)return 0;std::unique_ptr<Session>s(static_cast<Session*>(ptr));if(!tabula_cpu_options(ptr,weights,anchored))return 0;
 struct Work{Session*s;uint32_t rows,metric;double*out;bool global;}work{s.get(),rows,0,output,false};
 for(uint32_t method=0;method<19;method++){if(cancelled&&cancelled(context))return 0;work.global=method>=15;work.metric=method;s->global=work.global?method-14:0;s->methods={method,method,method};
  dispatch_apply_f((rows+63)/64,dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),&work,[](void*ctx,size_t chunk){auto&w=*static_cast<Work*>(ctx);for(uint32_t i=uint32_t(chunk)*64;i<std::min(w.rows,uint32_t(chunk+1)*64);i++){double groups[3],inc=0;w.s->groups(uint64_t(i)*w.rows+i,groups,w.global?&inc:nullptr);if(w.global)w.out[uint64_t(i)*49+45+w.metric-15]=inc;else for(int g=0;g<3;g++)w.out[uint64_t(i)*49+w.metric*3+g]=groups[g];}});
 }return 1;
}
