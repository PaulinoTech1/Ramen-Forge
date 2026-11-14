// Engine runtime host: a small program compiled from the REAL engine headers and
// the asset's generated C++. Ramen Forge asks it for frames over a pipe; every
// frame is produced by the engine's own code path:
//   pose<Name>(clip, t) / build<Name>()  ->  transformMesh (mesh.h)  ->  litVertex (visuals.h)
// and the Forge draws those exact LitVertex buffers with the engine's GLSL (gfx.h).
import { pascal } from './cpp';

export const HOST_PROTOCOL = 1;

export function generateEngineHost(assetId: string, opts: { modelHeader: string; animHeader?: string }): string {
  const N = pascal(assetId); const lc = N[0].toLowerCase() + N.slice(1);
  return `// GENERATED Ramen Forge engine runtime host for ${assetId} (protocol ${HOST_PROTOCOL}).
// Reads one command per line on stdin, answers with framed binary on stdout:
//   info                      -> "RFJ1" u32 len, JSON
//   pose <clip> <t> <x> <z> <rotY>   -> "RFV1" u32 n, n x LitVertex (posed model, placed with transformMesh)
//   static <x> <z> <rotY>     -> "RFV1" ... (build${N}())
//   egg <x> <y> <z>           -> "RFV1" ... (the game's egg: sphereMesh(.08f,4,6), white)
//   quit
#define _CRT_SECURE_NO_WARNINGS
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
#include "gameplay/mesh.h"
#include "gameplay/visuals.h"
#include "${opts.modelHeader}"
${opts.animHeader ? `#include "${opts.animHeader}"` : ''}
namespace {
void frame(const char* tag,const void* data,unsigned bytes) {
 std::fwrite(tag,1,4,stdout); std::fwrite(&bytes,4,1,stdout);
 if(bytes) std::fwrite(data,1,bytes,stdout);
 std::fflush(stdout);
}
void emit(const ramen::Model& m) {
 std::vector<ramen::LitVertex> out;
 for(const auto& p:m.parts) for(const auto& v:p.mesh.vertices) out.push_back(ramen::litVertex(v,p));
 frame("RFV1",out.data(),static_cast<unsigned>(out.size()*sizeof(ramen::LitVertex)));
}
ramen::Model place(const ramen::Model& m,float x,float z,float rotY) {
 ramen::Model o; o.parts.reserve(m.parts.size());
 for(const auto& p:m.parts) { ramen::ModelPart q=p; q.mesh=ramen::transformMesh(p.mesh,x,0.f,z,rotY); o.parts.push_back(q); }
 return o;
}
float arg(char*& s) { return std::strtof(s,&s); }
}
int main() {
#ifdef _WIN32
 _setmode(_fileno(stdout),_O_BINARY);
#endif
 char line[512];
 while(std::fgets(line,sizeof(line),stdin)) {
  char* s=line; while(*s==' ') s++;
  if(!std::strncmp(s,"quit",4)) break;
  if(!std::strncmp(s,"info",4)) {
   std::string j="{\\"protocol\\":${HOST_PROTOCOL},\\"asset\\":\\"${assetId}\\",\\"staticVertices\\":"+std::to_string(ramen::forge::k${N}EngineVertices)+",\\"meshVertexBytes\\":"+std::to_string(sizeof(ramen::MeshVertex))+",\\"litVertexBytes\\":"+std::to_string(sizeof(ramen::LitVertex));
${opts.animHeader ? `   j+=",\\"poseVertices\\":"+std::to_string(ramen::forge::k${N}PoseVertices)+",\\"clips\\":[";
   for(int c=0;c<ramen::forge::k${N}ClipCount;c++) { const auto& k=ramen::forge::${lc}Clip(c); char b[256]; std::snprintf(b,sizeof(b),"%s{\\"id\\":\\"%s\\",\\"duration\\":%.4f,\\"loop\\":%s,\\"frames\\":%d}",c?",":"",k.id,static_cast<double>(k.duration),k.loop?"true":"false",k.frames); j+=b; }
   j+="]";` : `   j+=",\\"clips\\":[]";`}
   j+="}";
   frame("RFJ1",j.data(),static_cast<unsigned>(j.size()));
  } else if(!std::strncmp(s,"pose",4)) {
   s+=4; const int clip=static_cast<int>(arg(s)); const float t=arg(s),x=arg(s),z=arg(s),r=arg(s);
${opts.animHeader ? `   emit(place(ramen::forge::pose${N}(clip,t),x,z,r));` : `   (void)clip; (void)t; emit(place(ramen::forge::build${N}(),x,z,r));`}
  } else if(!std::strncmp(s,"static",6)) {
   s+=6; const float x=arg(s),z=arg(s),r=arg(s);
   emit(place(ramen::forge::build${N}(),x,z,r));
  } else if(!std::strncmp(s,"egg",3)) {
   s+=3; const float x=arg(s),y=arg(s),z=arg(s);
   ramen::Model m; m.parts.push_back(ramen::ModelPart{ramen::transformMesh(ramen::sphereMesh(.08f,4,6),x,y,z,0.f),1.f,1.f,1.f});
   emit(m);
  }
 }
 return 0;
}
`;
}
