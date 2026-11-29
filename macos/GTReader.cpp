#include "GTReader.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include <unistd.h>
#include <xlocale.h>
namespace {
struct Frame {
 char type;int state=0;bool suppressed=false,skipRoot=false,profileRoot=false,learning=false;
 uint64_t start=0,count=0;std::string key;std::vector<std::string>path;std::vector<double>profile;
};
class Reader {
 int fd;uint64_t position,end,bufferStart=0;size_t available=0;std::array<unsigned char,1048576>buffer;
 size_t profileIndex=SIZE_MAX;int mode;bool learningRoot,started=false,finished=false;std::vector<Frame>stack;std::vector<unsigned char>out;std::vector<double>numbers;locale_t locale;
 [[noreturn]] void fail(const std::string&text){throw std::runtime_error(text+" · octet "+std::to_string(position));}
 int peek(){if(position>=end)return -1;if(position<bufferStart||position>=bufferStart+available){bufferStart=position;ssize_t n=pread(fd,buffer.data(),std::min<uint64_t>(buffer.size(),end-position),off_t(position));if(n<=0)fail("Lecture GT interrompue ou fichier tronqué");available=size_t(n);}return buffer[size_t(position-bufferStart)];}
 int take(){int c=peek();if(c<0)fail("JSON GT incomplet");position++;return c;}
 void space(){while(true){int c=peek();if(c==' '||c=='\n'||c=='\r'||c=='\t')position++;else if(c==0xef){take();if(take()!=0xbb||take()!=0xbf)fail("Texte UTF-8 invalide");}else return;}}
 template<class T>void append(T value){const unsigned char*p=reinterpret_cast<const unsigned char*>(&value);out.insert(out.end(),p,p+sizeof(T));}
 void flushNumbers(){if(numbers.empty())return;out.push_back(13);append(uint32_t(numbers.size()));const auto*p=reinterpret_cast<const unsigned char*>(numbers.data());out.insert(out.end(),p,p+numbers.size()*8);numbers.clear();}
 void op(unsigned char code){flushNumbers();out.push_back(code);}
 void text(unsigned char code,const std::u16string&str){op(code);append(uint32_t(str.size()));const auto*p=reinterpret_cast<const unsigned char*>(str.data());out.insert(out.end(),p,p+str.size()*2);}
 static std::string ascii(const std::u16string&s){std::string r;r.reserve(s.size());for(char16_t c:s){if(c>127)return "?";r+=char(c);}return r;}
 int hex(){int c=take();if(c>='0'&&c<='9')return c-'0';if(c>='a'&&c<='f')return c-'a'+10;if(c>='A'&&c<='F')return c-'A'+10;fail("Échappement Unicode JSON invalide");}
 std::u16string string(bool keep){if(take()!='"')fail("Chaîne JSON attendue");std::u16string s;
  auto put=[&](uint32_t code){if(!keep)return;if(s.size()>=8388608)fail("Chaîne JSON GT trop volumineuse");if(code<=65535)s+=char16_t(code);else{code-=65536;s+=char16_t(0xd800+(code>>10));s+=char16_t(0xdc00+(code&1023));}};
  while(true){int c=take();if(c=='"')return s;if(c<32)fail("Caractère de contrôle dans une chaîne JSON");
   if(c=='\\'){int e=take();switch(e){case '"':case '\\':case '/':put(e);break;case 'b':put(8);break;case 'f':put(12);break;case 'n':put(10);break;case 'r':put(13);break;case 't':put(9);break;case 'u':{uint32_t v=0;for(int i=0;i<4;i++)v=v*16+hex();put(v);break;}default:fail("Échappement JSON invalide");}continue;}
   if(c<128){put(c);continue;}uint32_t code;int extra;uint32_t minimum;if(c>=0xc2&&c<=0xdf){code=c&31;extra=1;minimum=128;}else if(c>=0xe0&&c<=0xef){code=c&15;extra=2;minimum=2048;}else if(c>=0xf0&&c<=0xf4){code=c&7;extra=3;minimum=65536;}else fail("Texte UTF-8 invalide");for(int i=0;i<extra;i++){int next=take();if((next&0xc0)!=0x80)fail("Texte UTF-8 invalide");code=(code<<6)|(next&63);}if(code<minimum||code>0x10ffff||(code>=0xd800&&code<=0xdfff))fail("Texte UTF-8 invalide");put(code);
  }
 }
 double number(bool keep){
  peek();const auto*begin=buffer.data()+size_t(position-bufferStart),*p=begin,*stop=buffer.data()+available;
  while(p<stop&&((*p>='0'&&*p<='9')||*p=='-'||*p=='+'||*p=='.'||*p=='e'||*p=='E'))p++;
  if(p<stop){const auto*cursor=begin;auto digit=[](int c){return c>='0'&&c<='9';};if(cursor<p&&*cursor=='-')cursor++;
   if(cursor==p)fail("Nombre JSON invalide");if(*cursor=='0')cursor++;else{if(*cursor<'1'||*cursor>'9')fail("Nombre JSON invalide");while(cursor<p&&digit(*cursor))cursor++;}
   if(cursor<p&&*cursor=='.'){cursor++;if(cursor==p||!digit(*cursor))fail("Fraction JSON invalide");while(cursor<p&&digit(*cursor))cursor++;}
   if(cursor<p&&(*cursor=='e'||*cursor=='E')){cursor++;if(cursor<p&&(*cursor=='+'||*cursor=='-'))cursor++;if(cursor==p||!digit(*cursor))fail("Exposant JSON invalide");while(cursor<p&&digit(*cursor))cursor++;}
   if(cursor!=p)fail("Nombre JSON invalide");size_t size=size_t(p-begin);position+=size;if(!keep)return 0;
   if(size<128){char token[128];std::memcpy(token,begin,size);token[size]=0;return strtod_l(token,nullptr,locale);}return strtod_l(std::string(reinterpret_cast<const char*>(begin),size).c_str(),nullptr,locale);
  }
  std::string s;auto get=[&](){int c=take();if(keep){if(s.size()>1048576)fail("Nombre JSON trop long");s+=char(c);}};if(peek()=='-')get();if(peek()=='0')get();else{if(peek()<'1'||peek()>'9')fail("Nombre JSON invalide");while(peek()>='0'&&peek()<='9')get();}if(peek()=='.'){get();if(peek()<'0'||peek()>'9')fail("Fraction JSON invalide");while(peek()>='0'&&peek()<='9')get();}if(peek()=='e'||peek()=='E'){get();if(peek()=='+'||peek()=='-')get();if(peek()<'0'||peek()>'9')fail("Exposant JSON invalide");while(peek()>='0'&&peek()<='9')get();}return keep?strtod_l(s.c_str(),nullptr,locale):0;
 }
 bool insideLearning(const std::vector<std::string>&path){return std::find(path.begin(),path.end(),"learning")!=path.end();}
 bool projected(const std::vector<std::string>&path,const std::string&key,int c){if(mode==3||(c!='['&&c!='{'))return false;bool in=insideLearning(path);return (mode==0&&path.size()==2&&key=="learning")||(mode==1&&in&&(key=="geometry"||key=="geometricCircles"||key=="layers"))||(in&&(key=="points"||key=="normals"));}
 void range(unsigned char code,const Frame&f){op(code);out.push_back(f.type=='{'?1:2);append(f.start);append(position);append(code==10?uint64_t(0):f.count);}
 void finishFrame(){Frame frame=std::move(stack.back());stack.pop_back();if(frame.profileRoot)profileIndex=SIZE_MAX;if(!frame.suppressed)op(9);
  if(frame.skipRoot)range(11,frame);
  if(frame.profileRoot){op(12);append(uint32_t(frame.profile.size()));const auto*p=reinterpret_cast<const unsigned char*>(frame.profile.data());out.insert(out.end(),p,p+frame.profile.size()*8);}
  if(frame.learning)range(10,frame);
 }
 void value(std::vector<std::string>path={},bool suppressed=false,bool skip=false,bool profile=false,bool learning=false){space();int c=peek();uint64_t start=position;
  bool collecting=profileIndex!=SIZE_MAX;size_t profileDepth=collecting?stack.size()-profileIndex:0;
  if(collecting&&c!='['&&c!='-'&&!(c>='0'&&c<='9'))fail("Profil GT non numérique");
  if(collecting&&c=='['&&profileDepth>1)fail("Profil GT trop imbriqué");
  if(c=='{'||c=='['){position++;if(stack.size()>=256)fail("JSON GT trop imbriqué");if(!suppressed)op(c=='{'?1:2);Frame f;f.type=char(c);f.suppressed=suppressed;f.skipRoot=skip;f.profileRoot=profile;f.learning=learning;f.start=start;if(!suppressed)f.path=std::move(path);stack.push_back(std::move(f));if(profile)profileIndex=stack.size()-1;return;}
  if(c=='"'){auto s=string(!suppressed);if(!suppressed)text(4,s);return;}
  if(c=='-'||(c>='0'&&c<='9')){double n=number(!suppressed||collecting);if(collecting){auto&profile=stack[profileIndex].profile;if(profile.size()>=1048576)fail("Profil GT trop volumineux");profile.push_back(n);}if(!suppressed)numbers.push_back(n);return;}
  const char*literal=c=='t'?"true":c=='f'?"false":c=='n'?"null":nullptr;if(!literal)fail("Valeur JSON GT invalide");for(const char*p=literal;*p;p++)if(take()!=*p)fail("Valeur JSON GT invalide");if(!suppressed)op(c=='t'?6:c=='f'?7:8);
 }
public:
 Reader(int input,uint64_t start,uint64_t stop,int mode,int learning):fd(dup(input)),position(start),end(stop),mode(mode),learningRoot(learning!=0),locale(newlocale(LC_NUMERIC_MASK,"C",nullptr)){if(fd<0||!locale)throw std::runtime_error("Impossible d’ouvrir le lecteur GT natif");}
 ~Reader(){if(fd>=0)close(fd);if(locale)freelocale(locale);}
 int next(void*output,uint32_t capacity,uint32_t*written,uint64_t*offset,int*done){out.clear();const uint64_t began=position;auto deadline=std::chrono::steady_clock::now()+std::chrono::milliseconds(30);uint32_t steps=0;
  while(!finished){
   if(out.size()+numbers.size()*8>=std::min<uint32_t>(786432,capacity-262144))break;
   if(position-began>=16777216||((++steps&4095)==0&&std::chrono::steady_clock::now()>deadline))break;
   if(!started){started=true;value(learningRoot?std::vector<std::string>{"learning"}:std::vector<std::string>{});continue;}
   if(stack.empty()){space();if(peek()!=-1)fail("Données après la fin du JSON GT");finished=true;break;}
   auto&f=stack.back();space();int c=peek();
   if(f.type=='{'){
    if(f.state==0||f.state==3){if(c=='}'&&f.state==0){position++;finishFrame();continue;}if(c!='"')fail("Clé JSON GT invalide");auto key=string(!f.suppressed);f.key=ascii(key);if(!f.suppressed)text(3,key);space();if(take()!=':')fail("Deux-points JSON attendu");f.state=1;continue;}
    if(f.state==1){f.state=2;space();bool skip=!f.suppressed&&projected(f.path,f.key,peek()),profile=!f.suppressed&&mode==1&&insideLearning(f.path)&&f.key=="profiles"&&peek()=='[';bool learning=!f.suppressed&&!skip&&f.key=="learning"&&(peek()=='{'||peek()=='[');auto path=f.path;if(!f.suppressed)path.push_back(f.key);value(std::move(path),f.suppressed||skip||profile,skip,profile,learning);continue;}
    if(c=='}'){position++;finishFrame();continue;}if(c!=',')fail("Objet JSON GT invalide");position++;f.state=3;continue;
   }
   if(f.state==0||f.state==3){if(c==']'&&f.state==0){position++;finishFrame();continue;}f.state=2;if(!f.skipRoot||c=='['||c=='{')f.count++;auto path=f.path;if(!f.suppressed)path.push_back("*");value(std::move(path),f.suppressed);continue;}
   if(c==']'){position++;finishFrame();continue;}if(c!=',')fail("Tableau JSON GT invalide");position++;f.state=3;
  }
  flushNumbers();if(out.size()>capacity)fail("Bloc GT natif trop volumineux");std::memcpy(output,out.data(),out.size());*written=uint32_t(out.size());*offset=position;*done=finished?1:0;return 1;
 }
};
void errorText(char*out,uint32_t cap,const char*text){if(cap){std::strncpy(out,text,cap-1);out[cap-1]=0;}}
}
extern "C" void*tabula_gt_open(int fd,uint64_t start,uint64_t end,int mode,int learning,char*error,uint32_t errorSize){try{if(start>end||mode<0||mode>3)throw std::runtime_error("Plage GT invalide");return new Reader(fd,start,end,mode,learning);}catch(const std::exception&e){errorText(error,errorSize,e.what());return nullptr;}}
extern "C" int tabula_gt_next(void*ptr,void*out,uint32_t capacity,uint32_t*written,uint64_t*offset,int*done,char*error,uint32_t errorSize){try{if(!ptr||capacity<1048576||capacity>16777216)throw std::runtime_error("Bloc GT invalide");return static_cast<Reader*>(ptr)->next(out,capacity,written,offset,done);}catch(const std::exception&e){errorText(error,errorSize,e.what());return 0;}}
extern "C" void tabula_gt_close(void*ptr){delete static_cast<Reader*>(ptr);}
