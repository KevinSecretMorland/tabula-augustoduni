#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <map>
#include <memory>
#include <numeric>
#include <set>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <dispatch/dispatch.h>
namespace tabula {
struct V {
 enum Type{Null,Number,Bool,String,Array,Object}type=Null;
 double n=0;std::string s;std::vector<V>a;std::map<std::string,V>o;
 V()=default;V(double x):type(Number),n(x){} V(int x):V(double(x)){} V(size_t x):V(double(x)){} V(bool x):type(Bool),n(x){} V(const char*x):type(String),s(x){} V(std::string x):type(String),s(std::move(x)){}
 static V arr(){V v;v.type=Array;return v;}static V obj(){V v;v.type=Object;return v;}
 static V arr(std::initializer_list<V>x){V v=arr();v.a=x;return v;}
 V&operator[](const std::string&key){if(type==Null)type=Object;return o[key];}const V&operator[](const std::string&key)const{static const V empty;auto i=o.find(key);return i==o.end()?empty:i->second;}
 V&operator[](size_t i){return a.at(i);}const V&operator[](size_t i)const{return a.at(i);}
 double num(double fallback=0)const{return type==Number||type==Bool?n:fallback;}bool yes()const{return n!=0;}std::string str(std::string fallback="")const{return type==String?s:fallback;}
 size_t size()const{return a.size();}void push(V v){a.push_back(std::move(v));}
};
struct Parser{const char*p,*end;int depth=0;void space(){while(p<end&&(*p==' '||*p=='\n'||*p=='\r'||*p=='\t'))p++;}char get(){if(p==end)throw std::runtime_error("Requête C++ tronquée");return *p++;}std::string text(){if(get()!='"')throw std::runtime_error("Chaîne attendue");std::string s;while(true){char c=get();if(c=='"')break;if(c=='\\'){char d=get();if(d=='n')s+='\n';else if(d=='r')s+='\r';else if(d=='t')s+='\t';else if(d=='b')s+='\b';else if(d=='f')s+='\f';else if(d=='u'){unsigned code=0;for(int i=0;i<4;i++){char h=get();code=code*16+(h<='9'?h-'0':(h|32)-'a'+10);}if(code<128)s+=char(code);else if(code<2048){s+=char(192|(code>>6));s+=char(128|(code&63));}else{s+=char(224|(code>>12));s+=char(128|((code>>6)&63));s+=char(128|(code&63));}}else s+=d;}else s+=c;}return s;}
 V value(){space();if(++depth>128)throw std::runtime_error("Requête trop imbriquée");V v;char c=p<end?*p:0;if(c=='{'){p++;v=V::obj();space();if(p<end&&*p=='}')p++;else while(true){space();std::string key=text();space();if(get()!=':')throw std::runtime_error("Objet invalide");v[key]=value();space();char d=get();if(d=='}')break;if(d!=',')throw std::runtime_error("Objet invalide");}}
 else if(c=='['){p++;v=V::arr();space();if(p<end&&*p==']')p++;else while(true){v.push(value());space();char d=get();if(d==']')break;if(d!=',')throw std::runtime_error("Tableau invalide");}}
 else if(c=='"')v=V(text());else if(c=='t'||c=='f'||c=='n'){std::string word=c=='t'?"true":c=='f'?"false":"null";for(char d:word)if(get()!=d)throw std::runtime_error("Valeur invalide");if(c!='n')v=V(c=='t');}
 else {const char*start=p;while(p<end&&((*p>='0'&&*p<='9')||*p=='-'||*p=='+'||*p=='.'||*p=='e'||*p=='E'))p++;if(start==p)throw std::runtime_error("Nombre invalide");v=V(std::strtod(std::string(start,p).c_str(),nullptr));}depth--;return v;}
};
inline V parse(const std::string&s){Parser p{s.data(),s.data()+s.size()};V v=p.value();p.space();if(p.p!=p.end)throw std::runtime_error("Données après la requête");return v;}
inline void quote(const std::string&s,std::string&out){out+='"';for(unsigned char c:s){if(c=='"'||c=='\\'){out+='\\';out+=c;}else if(c<32){const char*h="0123456789abcdef";out+="\\u00";out+=h[c>>4];out+=h[c&15];}else out+=c;}out+='"';}
inline void json(const V&v,std::string&out){if(v.type==V::Null)out+="null";else if(v.type==V::Bool)out+=v.yes()?"true":"false";else if(v.type==V::String)quote(v.s,out);else if(v.type==V::Number){if(!std::isfinite(v.n))out+="null";else{char b[64];snprintf(b,sizeof b,"%.17g",v.n);out+=b;}}else if(v.type==V::Array){out+='[';for(size_t i=0;i<v.a.size();i++){if(i)out+=',';json(v.a[i],out);}out+=']';}else{out+='{';bool first=true;for(const auto&[k,x]:v.o){if(!first)out+=',';first=false;quote(k,out);out+=':';json(x,out);}out+='}';}}
using P=std::array<double,3>;
inline P point(const V&v){return {v[0].num(),v[1].num(),v.size()>2?v[2].num():0};}
inline V value(P p){return V::arr({p[0],p[1],p[2]});}
inline double sq(double x){return x*x;}inline double distance(P a,P b){return sq(a[0]-b[0])+sq(a[1]-b[1])+sq(a[2]-b[2]);}
struct Job{std::atomic<bool>cancelled{false};std::atomic<int>state{0};std::atomic<uint64_t>done{0},total{1},used{0};std::atomic<double>metric{NAN};std::string result,error;void check(){if(cancelled)throw std::runtime_error("Calcul natif annulé");}void progress(uint64_t d,uint64_t t){done=d;total=t;check();}};
struct Tree{
 struct Node{int id,axis,left=-1,right=-1;};const std::vector<P>&points;std::vector<Node>nodes;int root;
 Tree(const std::vector<P>&p,int dims=3,bool tie=true):points(p){std::vector<int>ids(p.size());std::iota(ids.begin(),ids.end(),0);root=build(ids,0,dims,tie);}
 int build(std::vector<int>ids,int depth,int dims,bool tie){if(ids.empty())return -1;int axis=depth%dims;std::stable_sort(ids.begin(),ids.end(),[&](int a,int b){return points[a][axis]<points[b][axis]||(tie&&points[a][axis]==points[b][axis]&&a<b);});int mid=int(ids.size()/2),at=int(nodes.size());nodes.push_back({ids[mid],axis});int l=build({ids.begin(),ids.begin()+mid},depth+1,dims,tie),r=build({ids.begin()+mid+1,ids.end()},depth+1,dims,tie);nodes[at].left=l;nodes[at].right=r;return at;}
 std::vector<std::pair<double,int>>nearest(P q,int k,int exclude=-1,bool visitNearFirst=false,bool tie=true)const{std::vector<std::pair<double,int>>best;best.reserve(k+1);auto visit=[&](auto&&self,int at)->void{if(at<0)return;const Node&n=nodes[at];double delta=q[n.axis]-points[n.id][n.axis];int l=delta<0?n.left:n.right,r=delta<0?n.right:n.left;auto add=[&](){if(n.id==exclude)return;double d=distance(q,points[n.id]);if(!tie){if(best.empty()||d<best[0].first)best={{d,n.id}};return;}std::pair<double,int>v{d,n.id};auto i=std::lower_bound(best.begin(),best.end(),v);if(i-best.begin()<k){best.insert(i,v);if(best.size()>size_t(k))best.pop_back();}};if(visitNearFirst)self(self,l);add();if(!visitNearFirst)self(self,l);if(best.size()<size_t(k)||delta*delta<=(best.empty()?INFINITY:best.back().first))self(self,r);};visit(visit,root);return best;}
};
V geometry(const V&,Job&);V icpKernel(const V&,Job&);V graphKernel(const V&,Job&);V contactKernel(const V&,Job&);V zonesKernel(const V&,Job&);V curvesKernel(const V&,Job&);
}
