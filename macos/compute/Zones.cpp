#include "Value.hpp"
#include <mutex>
#include <deque>
namespace tabula {
using Link=std::array<int,2>;
static std::map<int,Link> links(const V&patches){std::map<std::pair<double,double>,std::vector<const V*>>groups;std::map<int,Link>result;for(auto&p:patches.a){int id=int(p["id"].num());result[id]={-1,-1};groups[{p["layer"].num(),p["step"].num()}].push_back(&p);}for(auto&[key,group]:groups){if(group.size()<2)continue;double x=0,y=0;for(auto p:group){x+=(*p)["x"].num();y+=(*p)["y"].num();}x/=group.size();y/=group.size();std::sort(group.begin(),group.end(),[&](auto a,auto b){double aa=std::atan2((*a)["y"].num()-y,(*a)["x"].num()-x),bb=std::atan2((*b)["y"].num()-y,(*b)["x"].num()-x);return aa<bb||(aa==bb&&(*a)["id"].num()<(*b)["id"].num());});for(size_t i=0;i<group.size();i++){auto p=group[i],q=group[(i+1)%group.size()];if((*p)["anchor"].num()==(*q)["anchor"].num())continue;std::unordered_set<int>own;for(auto id:(*p)["indices"].a)own.insert(int(id.num()));bool share=false;for(auto id:(*q)["indices"].a)if(own.count(int(id.num()))){share=true;break;}if(share){int a=int((*p)["id"].num()),b=int((*q)["id"].num());result[a][1]=b;result[b][0]=a;}}}return result;}
// Exact Jaccard, with an admissible upper bound on the remaining intersection.
static double jaccard(const std::vector<uint32_t>&a,const std::vector<uint32_t>&b,double threshold){
 size_t i=0,j=0,common=0;if(a.empty()||b.empty())return 0;size_t visits=0;
 while(i<a.size()&&j<b.size()){if(a[i]==b[j]){common++;i++;j++;}else if(a[i]<b[j])i++;else j++;
  if((++visits&31)==0){const size_t possible=common+std::min(a.size()-i,b.size()-j);if(double(possible)/(a.size()+b.size()-possible)+1e-12<threshold)return -1;}
 }return double(common)/(a.size()+b.size()-common);
}
struct OverlapRecord{int direction;std::array<std::vector<uint32_t>,2>points,cells;};
struct OverlapData{std::vector<OverlapRecord>records;size_t bytes=0;std::mutex lock;std::unordered_map<uint64_t,std::array<double,4>>exact;std::deque<uint64_t>order;};
static std::mutex overlapLock;static std::map<std::string,std::shared_ptr<OverlapData>>overlapData;static std::deque<std::string>overlapOrder;
static std::shared_ptr<OverlapData>prepareOverlap(const V&input){auto data=std::make_shared<OverlapData>();data->records.reserve(input.size());for(const auto&r:input.a){OverlapRecord record;record.direction=int(r["direction"].num());for(int f=0;f<2;f++){record.points[f].reserve(r["points"][f].size());for(const auto&p:r["points"][f].a)record.points[f].push_back(uint32_t(p.num()));data->bytes+=record.points[f].size()*sizeof(uint32_t);if(r["cells"].type==V::Array){for(const auto&v:r["cells"][f].a)record.cells[f].push_back(uint32_t(v.num()));data->bytes+=record.cells[f].size()*sizeof(uint32_t);}}data->records.push_back(std::move(record));}data->bytes+=data->records.size()*sizeof(OverlapRecord);return data;}
static void storeOverlap(const std::string&key,const std::shared_ptr<OverlapData>&data){if(key.empty()||data->bytes>128*1024*1024)throw std::runtime_error("Préparation de recouvrement invalide ou trop volumineuse");std::lock_guard<std::mutex>guard(overlapLock);overlapData.erase(key);overlapOrder.erase(std::remove(overlapOrder.begin(),overlapOrder.end(),key),overlapOrder.end());size_t bytes=data->bytes;for(const auto&entry:overlapData)bytes+=entry.second->bytes;while(!overlapOrder.empty()&&(overlapData.size()>=2||bytes>128*1024*1024)){auto old=overlapOrder.front();overlapOrder.pop_front();bytes-=overlapData[old]->bytes;overlapData.erase(old);}overlapData[key]=data;overlapOrder.push_back(key);}
static double overlapScore(const std::shared_ptr<OverlapData>&data,size_t a,size_t b,int f,double threshold,bool spatial=false){const int column=f+(spatial?2:0);if(a>b)std::swap(a,b);const uint64_t key=(uint64_t(a)<<32)|uint64_t(b);{std::lock_guard<std::mutex>guard(data->lock);auto it=data->exact.find(key);if(it!=data->exact.end()&&it->second[column]>=0)return it->second[column];}
 const double value=jaccard(spatial?data->records[a].cells[f]:data->records[a].points[f],spatial?data->records[b].cells[f]:data->records[b].points[f],threshold);if(value>=0){std::lock_guard<std::mutex>guard(data->lock);auto it=data->exact.find(key);if(it==data->exact.end()){if(data->exact.size()>=65536){data->exact.erase(data->order.front());data->order.pop_front();}data->order.push_back(key);it=data->exact.emplace(key,std::array<double,4>{-1,-1,-1,-1}).first;}it->second[column]=value;}return value;
}
static V overlapGroups(const std::shared_ptr<OverlapData>&data,double threshold,Job&job,size_t sweepIndex=0,size_t sweepTotal=0,bool combined=false){const auto&records=data->records;
  struct Group{size_t ref;std::vector<size_t>members;std::vector<std::array<double,3>>similarities;};std::vector<Group>groups;
  std::array<std::unordered_map<uint32_t,std::vector<size_t>>,2>prefix;std::vector<size_t>stamps;std::vector<size_t>candidates;
  for(size_t z=0;z<records.size();z++){
   if(combined)job.progress(200000+uint64_t(800000.*(sweepIndex*records.size()+z)/(sweepTotal*records.size())),1000000);else job.progress(sweepTotal?sweepIndex*records.size()+z:z,sweepTotal?sweepTotal*records.size():records.size());const auto&r=records[z];const size_t side=r.direction==1?0:1;candidates.clear();
   // Lookup only: querying an absent source point must not allocate an index entry.
   for(uint32_t p:r.points[0]){auto it=prefix[side].find(p);if(it==prefix[side].end())continue;for(size_t i:it->second)if(stamps[i]!=z+1){stamps[i]=z+1;candidates.push_back(i);}}
   std::sort(candidates.begin(),candidates.end());int best=-1;double bestSimilarity=-1;std::array<double,2>bestValues{};
   for(size_t i:candidates){const auto&ref=records[groups[i].ref];if(ref.direction!=r.direction)continue;bool sizes=true;for(int f=0;f<2;f++)if(double(std::min(ref.points[f].size(),r.points[f].size()))/std::max<size_t>({1,ref.points[f].size(),r.points[f].size()})+1e-12<threshold){sizes=false;break;}if(!sizes)continue;
    const int first=ref.points[0].size()+r.points[0].size()<=ref.points[1].size()+r.points[1].size()?0:1;std::array<double,2>values{};
    values[first]=overlapScore(data,groups[i].ref,z,first,threshold);if(values[first]+1e-12<threshold)continue;
    values[1-first]=overlapScore(data,groups[i].ref,z,1-first,threshold);const double similarity=std::min(values[0],values[1]);
    if(similarity+1e-12>=threshold&&(similarity>bestSimilarity||(similarity==bestSimilarity&&int(i)<best))){best=int(i);bestSimilarity=similarity;bestValues=values;}
   }
   if(best>=0){groups[best].members.push_back(z);groups[best].similarities.push_back({double(z),bestValues[0],bestValues[1]});}
   else{size_t i=groups.size();groups.push_back({z,{z},{{double(z),1,1}}});stamps.push_back(0);size_t count=std::min<size_t>(r.points[0].size(),size_t(std::floor((1-threshold)*r.points[0].size()+1e-9))+1);for(size_t n=0;n<count;n++)prefix[side][r.points[0][n]].push_back(i);}
  }
  V output=V::arr();for(const auto&g:groups){V o=V::obj(),members=V::arr(),similarities=V::arr();o["reference"]=g.ref;for(auto i:g.members)members.push(i);for(auto v:g.similarities)similarities.push(V::arr({v[0],v[1],v[2]}));o["members"]=members;o["similarities"]=similarities;output.push(o);}return output;
}
#include "OverlapAutomatic.inc"
V zonesKernel(const V&q,Job&job){std::string op=q["op"].str();if(op=="automaticOverlap")return automaticOverlap(q,job);if(op=="overlapGeometry")return overlapGeometry(q,job);if(op=="groupsSweep")return overlapSweep(q,job);if(op=="groupsPrepare"){
 auto data=prepareOverlap(q["records"]);storeOverlap(q["context"].str(),data);V result=V::obj();result["ready"]=true;result["records"]=data->records.size();result["bytes"]=data->bytes;return result;
 }if(op=="links"){V output=V::arr();for(const auto&side:q["sets"].a){V rows=V::arr();auto map=links(side);for(auto[id,l]:map)rows.push(V::arr({id,l[0]<0?V():V(l[0]),l[1]<0?V():V(l[1])}));output.push(rows);}return output;}
 if(op=="groups"){
  const double threshold=q["threshold"].num(.7);std::shared_ptr<OverlapData>data;
  if(q["context"].type==V::String){if(q["records"].type==V::Array){data=prepareOverlap(q["records"]);storeOverlap(q["context"].str(),data);}else{std::lock_guard<std::mutex>guard(overlapLock);auto it=overlapData.find(q["context"].str());if(it==overlapData.end())throw std::runtime_error("Recouvrement natif expiré");data=it->second;}}else data=prepareOverlap(q["records"]);const auto&records=data->records;
  V output=overlapGroups(data,threshold,job);if(q["context"].type==V::String){V result=V::obj();result["groups"]=output;result["prepared"]=true;return result;}return output;
 }

 std::map<int,Link>linksA,linksB;for(auto v:q["links"][0].a)linksA[int(v[0].num())]={v[1].type==V::Null?-1:int(v[1].num()),v[2].type==V::Null?-1:int(v[2].num())};for(auto v:q["links"][1].a)linksB[int(v[0].num())]={v[1].type==V::Null?-1:int(v[1].num()),v[2].type==V::Null?-1:int(v[2].num())};auto key=[](int a,int b){return std::to_string(a)+"|"+std::to_string(b);};std::unordered_map<std::string,size_t>nodes;for(size_t i=0;i<q["nodes"].size();i++){auto p=q["nodes"][i];nodes[key(int(p["a"].num()),int(p["b"].num()))]=i;}std::set<std::string>seen;V blocks=V::arr();int minSize=int(q["minSize"].num(5));
 for(int direction:{1,-1}){std::set<size_t>visited;auto neighbor=[&](size_t i,bool next)->int{const auto&p=q["nodes"][i];int a=int(p["a"].num()),b=int(p["b"].num());auto aa=linksA.find(a),bb=linksB.find(b);if(aa==linksA.end()||bb==linksB.end())return -1;int x=aa->second[next?1:0],y=bb->second[direction==1?(next?1:0):(next?0:1)];if(x<0||y<0)return -1;auto it=nodes.find(key(x,y));return it==nodes.end()?-1:int(it->second);};
  auto collect=[&](size_t start){std::vector<size_t>run;std::set<int>ownA,ownB;int i=int(start);while(i>=0&&!visited.count(i)){auto p=q["nodes"][i];int a=int(p["a"].num()),b=int(p["b"].num());if(ownA.count(a)||ownB.count(b))break;visited.insert(i);ownA.insert(a);ownB.insert(b);run.push_back(i);i=neighbor(i,true);}if(run.size()<size_t(minSize))return;std::vector<std::string>signature;for(auto id:run){auto p=q["nodes"][id];signature.push_back(key(int(p["a"].num()),int(p["b"].num())));}std::sort(signature.begin(),signature.end());std::string name;for(auto&s:signature){if(!name.empty())name+=';';name+=s;}if(!seen.insert(name).second)return;bool closed=i==int(start);int possible=int(run.size()*2),supported=closed?possible:int(2*(run.size()-1));double continuity=double(supported)/possible,quality=0;V pairs=V::arr();for(auto id:run){pairs.push(q["nodes"][id]);quality+=q["nodes"][id]["quality"].num();}quality/=run.size();V block=V::obj();block["pairs"]=pairs;block["direction"]=direction;block["closed"]=closed;block["possible"]=possible;block["supported"]=supported;block["continuity"]=continuity;block["meanQuality"]=quality;block["score"]=100*continuity*quality;block["layers"]=V::arr({q["layersA"][std::to_string(int(pairs[0]["a"].num()))],q["layersB"][std::to_string(int(pairs[0]["b"].num()))]});blocks.push(block);};
  for(size_t i=0;i<q["nodes"].size();i++){if(i%128==0)job.progress(i,q["nodes"].size()*2);if(neighbor(i,false)<0&&!visited.count(i))collect(i);}for(size_t i=0;i<q["nodes"].size();i++)if(!visited.count(i))collect(i);
 }
 std::stable_sort(blocks.a.begin(),blocks.a.end(),[](const V&a,const V&b){return a["score"].num()>b["score"].num()||(a["score"].num()==b["score"].num()&&(a["pairs"].size()>b["pairs"].size()||(a["pairs"].size()==b["pairs"].size()&&a["pairs"][0]["a"].num()<b["pairs"][0]["a"].num())));});return blocks;
}
}
