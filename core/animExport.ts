// Animation export (Stage 1): clips are baked into vertex keyframes over one
// shared topology. The generated C++ only uses gameplay/mesh.h types: it blends
// two keyframes and returns an ordinary ramen::Model, so the engine needs no new
// animation system (a call site picks the clip from player state).
import type { AssetDoc } from './doc';
import { compile, type CompileSettings } from './compile';
import { type ClipDoc, sampleClip } from './anim';
import { ENGINE } from './engineContract';
import { Fnv64 } from './hash';
import { cppFloat, pascal, CPP_SOURCE_MAX_BYTES, CPP_SOURCE_WARN_BYTES } from './cpp';

export const ANIM_FPS = 20;
const f = Math.fround;

export interface BakedClip { id: string; name: string; duration: number; loop: boolean; first: number; frames: number; engineState?: string }
export interface BakedPart { name: string; color: [number, number, number]; roughness: number; metalness: number; textureSlot: number; idx: number[] }
export interface BakedAnim {
  clips: BakedClip[]; parts: BakedPart[]; unique: number; frames: number;
  uv: Float32Array; shade: Uint8Array; pos: Int16Array; nrm: Int8Array; center: [number, number, number]; scale: [number, number, number];
  engineVerticesPerFrame: number; bounds: { min: number[]; max: number[] };
}

export function frameTimes(c: ClipDoc, fps = ANIM_FPS): number[] {
  // frames: the bake rate, capped at 4 per key span (slow, simple clips need few keyframes)
  const cap = Math.max(6, (c.keys.length - 1) * 4);
  if (c.loop) { const n = Math.max(2, Math.min(cap, Math.round(c.duration * fps))); return [...Array(n).keys()].map(i => (i * c.duration) / n); }
  const n = Math.max(2, Math.min(cap + 1, Math.round(c.duration * fps) + 1)); return [...Array(n).keys()].map(i => (i * c.duration) / (n - 1));
}

export function bakeAnimation(doc: AssetDoc, clips: ClipDoc[], settings: CompileSettings, fps = ANIM_FPS): BakedAnim {
  if (!clips.length) throw new Error('No clips to bake');
  const F = ENGINE.meshVertexFloats;
  const frames: { clip: number; verts: Float32Array[] }[] = [];
  let shape: number[] | null = null; let meta: BakedPart[] = [];
  clips.forEach((c, ci) => {
    for (const t of frameTimes(c, fps)) {
      const r = compile(doc, { ...settings, mergeByMaterial: false }, { pose: sampleClip(c, t) });
      if (!r.ok) throw new Error(`Clip "${c.name}" at ${t.toFixed(2)}s does not compile: ${r.issues.filter(i => i.severity === 'error').map(i => i.message).join('; ')}`);
      const sh = r.parts.map(p => p.vertices.length);
      if (!shape) { shape = sh; meta = r.parts.map(p => ({ name: p.name, color: p.color, roughness: p.roughness, metalness: p.metalness, textureSlot: p.textureSlot, idx: [] })); }
      else if (sh.length !== shape.length || sh.some((n, i) => n !== shape![i])) throw new Error(`Clip "${c.name}" changes topology at ${t.toFixed(2)}s (parts or triangles differ); keyframes need one shared topology.`);
      frames.push({ clip: ci, verts: r.parts.map(p => p.vertices) });
    }
  });
  // global bounds -> int16 quantization
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const fr of frames) for (const v of fr.verts) for (let i = 0; i < v.length; i += F) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[i + k]); max[k] = Math.max(max[k], v[i + k]); }
  const center = [0, 1, 2].map(k => f((min[k] + max[k]) / 2)) as [number, number, number];
  const scale = [0, 1, 2].map(k => f(Math.max(1e-6, (max[k] - min[k]) / 2) / 32767)) as [number, number, number];
  const qp = (x: number, k: number) => Math.max(-32767, Math.min(32767, Math.round((x - center[k]) / scale[k])));
  const qn = (x: number) => Math.max(-127, Math.min(127, Math.round(x * 127)));
  // unique corners: identical in every frame (position, normal) and uv
  const map = new Map<string, number>(); const uniq: { part: number; corner: number }[] = [];
  meta.forEach((m, pi) => {
    const n = frames[0].verts[pi].length / F;
    for (let c = 0; c < n; c++) {
      const qsh = Math.max(0, Math.min(255, Math.round(frames[0].verts[pi][c * F + 6] * 255)));
      let key = `${frames[0].verts[pi][c * F + 7]},${frames[0].verts[pi][c * F + 8]},${qsh}|`;
      for (const fr of frames) { const v = fr.verts[pi]; const o = c * F; key += `${qp(v[o], 0)},${qp(v[o + 1], 1)},${qp(v[o + 2], 2)},${qn(v[o + 3])},${qn(v[o + 4])},${qn(v[o + 5])};`; }
      let u = map.get(key); if (u === undefined) { u = uniq.length; map.set(key, u); uniq.push({ part: pi, corner: c }); }
      m.idx.push(u);
    }
  });
  const U = uniq.length, NF = frames.length;
  const uv = new Float32Array(U * 2), shade = new Uint8Array(U), pos = new Int16Array(NF * U * 3), nrm = new Int8Array(NF * U * 3);
  uniq.forEach((q, u) => { const v0 = frames[0].verts[q.part]; uv[u * 2] = v0[q.corner * F + 7]; uv[u * 2 + 1] = v0[q.corner * F + 8]; shade[u] = Math.max(0, Math.min(255, Math.round(v0[q.corner * F + 6] * 255))); });
  frames.forEach((fr, fi) => uniq.forEach((q, u) => {
    const v = fr.verts[q.part], o = q.corner * F, d = (fi * U + u) * 3;
    pos[d] = qp(v[o], 0); pos[d + 1] = qp(v[o + 1], 1); pos[d + 2] = qp(v[o + 2], 2);
    nrm[d] = qn(v[o + 3]); nrm[d + 1] = qn(v[o + 4]); nrm[d + 2] = qn(v[o + 5]);
  }));
  let first = 0; const bclips: BakedClip[] = clips.map(c => { const n = frameTimes(c, fps).length; const b = { id: c.id, name: c.name, duration: c.duration, loop: c.loop, first, frames: n, engineState: c.engineState }; first += n; return b; });
  return { clips: bclips, parts: meta, unique: U, frames: NF, uv, shade, pos, nrm, center, scale, engineVerticesPerFrame: shape!.reduce((a, b) => a + b, 0) / F, bounds: { min, max } };
}

/** Decode one baked frame exactly like the generated C++ (float32 step by step). */
export function decodeFrame(b: BakedAnim, clip: number, seconds: number): { parts: { vertices: Float32Array; color: [number, number, number]; roughness: number; metalness: number; textureSlot: number }[] } {
  const c = b.clips[clip];
  let a: number, nb: number, w: number;
  if (c.loop) { let u = f(seconds % c.duration); if (u < 0) u = f(u + c.duration); const fp = f(f(u / f(c.duration)) * c.frames); a = Math.floor(fp); w = f(fp - a); a %= c.frames; nb = (a + 1) % c.frames; }
  else { const u = Math.min(c.duration, Math.max(0, seconds)); const fp = f(f(f(u) / f(c.duration)) * (c.frames - 1)); a = Math.min(c.frames - 1, Math.floor(fp)); w = f(fp - a); nb = Math.min(c.frames - 1, a + 1); }
  const U = b.unique, F = ENGINE.meshVertexFloats; const one = f(1 - w);
  return { parts: b.parts.map(p => {
    const out = new Float32Array(p.idx.length * F);
    p.idx.forEach((u, i) => {
      const pa = ((c.first + a) * U + u) * 3, pb = ((c.first + nb) * U + u) * 3, o = i * F;
      for (let k = 0; k < 3; k++) out[o + k] = f(f(f(f(b.pos[pa + k] * one) + f(b.pos[pb + k] * w)) * b.scale[k]) + b.center[k]);
      const n = [0, 1, 2].map(k => f(f(b.nrm[pa + k] * one) + f(b.nrm[pb + k] * w)));
      let len = f(Math.sqrt(f(f(f(n[0] * n[0]) + f(n[1] * n[1])) + f(n[2] * n[2]))));
      if (!(len > 1e-6)) { n[0] = 0; n[1] = 1; n[2] = 0; len = 1; }
      out[o + 3] = f(n[0] / len); out[o + 4] = f(n[1] / len); out[o + 5] = f(n[2] / len);
      out[o + 6] = f(b.shade[u] / 255); out[o + 7] = b.uv[u * 2]; out[o + 8] = b.uv[u * 2 + 1];
    });
    return { vertices: out, color: p.color, roughness: p.roughness, metalness: p.metalness, textureSlot: p.textureSlot };
  }) };
}

export function decodedLitHash(b: BakedAnim, clip: number, seconds: number): string {
  const h = new Fnv64();
  for (const p of decodeFrame(b, clip, seconds).parts) {
    const n = p.vertices.length / 9; const lit = new Float32Array(n * 15);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 6; k++) lit[i * 15 + k] = p.vertices[i * 9 + k]; lit[i * 15 + 6] = p.color[0]; lit[i * 15 + 7] = p.color[1]; lit[i * 15 + 8] = p.color[2]; lit[i * 15 + 9] = p.vertices[i * 9 + 6]; lit[i * 15 + 10] = p.vertices[i * 9 + 7]; lit[i * 15 + 11] = p.vertices[i * 9 + 8]; lit[i * 15 + 12] = p.textureSlot; lit[i * 15 + 13] = p.roughness; lit[i * 15 + 14] = p.metalness; }
    h.floats(lit);
  }
  return h.hex();
}

const ints = (a: ArrayLike<number>, per = 30) => { const l: string[] = []; for (let i = 0; i < a.length; i += per) l.push(' ' + Array.from({ length: Math.min(per, a.length - i) }, (_, k) => a[i + k]).join(',') + ','); return l.join('\n'); };

export function generateAnimCpp(assetId: string, b: BakedAnim, meta: { revision: string; checkHash: string }): { header: string; functionName: string; bytes: number; warnings: string[] } {
  const N = pascal(assetId), ns = `anim_${assetId}`, fn = `pose${N}`;
  const idxType = b.unique < 65536 ? 'unsigned short' : 'unsigned int';
  const L: string[] = [
    `// GENERATED by Ramen Forge: baked keyframe animation for ${assetId}. Do not edit by hand.`,
    `// revision: ${meta.revision}. ${b.clips.length} clips, ${b.frames} keyframes at up to ${ANIM_FPS} fps, ${b.unique} unique vertices, ${b.engineVerticesPerFrame} engine vertices per pose.`,
    `// Usage: ramen::Model m = ramen::forge::${fn}(ramen::forge::find${N}Clip("walk"), seconds);`,
    `// The result is an ordinary local-space Model (front +Z, feet at y=0): place it with transformModel and draw it with GpuScene::model().`,
    `// Clips are visual only: they never move the player (no root motion) and never change combat or collision.`,
    `#pragma once`, `#include <cmath>`, `#include <cstddef>`, `#include <cstring>`, `#include "gameplay/mesh.h"`, `namespace ramen::forge {`,
    `struct ForgeClip { const char* id; const char* name; float duration; bool loop; int first; int frames; };`,
    `namespace ${ns} {`,
    `inline constexpr int kUnique=${b.unique};`, `inline constexpr int kFrames=${b.frames};`,
    `inline constexpr float kCenter[3]={${b.center.map(cppFloat).join(',')}};`, `inline constexpr float kScale[3]={${b.scale.map(cppFloat).join(',')}};`,
    `inline constexpr ForgeClip kClips[]={`, ...b.clips.map(c => ` {"${c.id}","${c.name.replace(/"/g, "'")}",${cppFloat(c.duration)},${c.loop},${c.first},${c.frames}}, // ${c.engineState ?? ''}`), `};`,
    `inline constexpr float kUV[]={`, ...Array.from({ length: Math.ceil(b.uv.length / 24) }, (_, i) => ' ' + Array.from(b.uv.subarray(i * 24, i * 24 + 24)).map(cppFloat).join(',') + ','), `};`,
    `inline constexpr unsigned char kShade[]={`, ints(b.shade, 36), `};`,
    `inline constexpr short kPos[]={`, ints(b.pos), `};`,
    `inline constexpr signed char kNrm[]={`, ints(b.nrm), `};`,
  ];
  b.parts.forEach((p, i) => L.push(`inline constexpr ${idxType} kIdx${i}[]={ // ${p.name}`, ints(p.idx, 32), `};`));
  L.push(
    `template<class Index> inline Mesh decode(const Index* idx,std::size_t n,int fa,int fb,float w) {`,
    ` Mesh m; m.vertices.reserve(n); const float one=1.f-w;`,
    ` for(std::size_t i=0;i<n;i++) {`,
    `  const int u=static_cast<int>(idx[i]);`,
    `  const short* pa=kPos+(static_cast<std::size_t>(fa)*kUnique+u)*3; const short* pb=kPos+(static_cast<std::size_t>(fb)*kUnique+u)*3;`,
    `  const signed char* na=kNrm+(static_cast<std::size_t>(fa)*kUnique+u)*3; const signed char* nb=kNrm+(static_cast<std::size_t>(fb)*kUnique+u)*3;`,
    `  float p[3],nr[3];`,
    `  for(int k=0;k<3;k++) { const float q=static_cast<float>(pa[k])*one+static_cast<float>(pb[k])*w; const float s=q*kScale[k]; p[k]=s+kCenter[k]; const float a=static_cast<float>(na[k])*one; const float b=static_cast<float>(nb[k])*w; nr[k]=a+b; }`,
    `  const float x2=nr[0]*nr[0]; const float y2=nr[1]*nr[1]; const float z2=nr[2]*nr[2]; const float sum=x2+y2+z2; float len=std::sqrt(sum);`,
    `  if(!(len>1e-6f)) { nr[0]=0.f; nr[1]=1.f; nr[2]=0.f; len=1.f; }`,
    `  m.vertices.push_back(MeshVertex{p[0],p[1],p[2],nr[0]/len,nr[1]/len,nr[2]/len,static_cast<float>(kShade[u])/255.f,kUV[u*2],kUV[u*2+1]});`,
    ` }`, ` return m;`, `}`,
    `} // namespace ${ns}`,
    `inline constexpr int k${N}ClipCount=${b.clips.length};`,
    `inline constexpr std::size_t k${N}PoseVertices=${b.engineVerticesPerFrame};`,
    `inline constexpr const char* k${N}AnimCheckHash="${meta.checkHash}"; // clip 0 at t=0, LitVertex FNV-1a64`,
    `inline const ForgeClip& ${N[0].toLowerCase() + N.slice(1)}Clip(int clip) { return ${ns}::kClips[clip<0?0:(clip>=k${N}ClipCount?k${N}ClipCount-1:clip)]; }`,
    `inline int find${N}Clip(const char* id) { for(int i=0;i<k${N}ClipCount;i++) if(std::strcmp(${ns}::kClips[i].id,id)==0) return i; return 0; }`,
    `/** Pose at time t (seconds): loops wrap, one-shots clamp; blends the two nearest keyframes. */`,
    `inline Model ${fn}(int clip,float seconds) {`,
    ` const ForgeClip& c=${N[0].toLowerCase() + N.slice(1)}Clip(clip);`,
    ` int a=0,b=0; float w=0.f;`,
    ` if(c.loop) { float u=std::fmod(seconds,c.duration); if(u<0.f) u=u+c.duration; const float fp=(u/c.duration)*static_cast<float>(c.frames); a=static_cast<int>(std::floor(fp)); w=fp-static_cast<float>(a); a%=c.frames; b=(a+1)%c.frames; }`,
    ` else { const float u=seconds<0.f?0.f:(seconds>c.duration?c.duration:seconds); const float fp=(u/c.duration)*static_cast<float>(c.frames-1); a=static_cast<int>(std::floor(fp)); if(a>c.frames-1) a=c.frames-1; w=fp-static_cast<float>(a); b=a+1<c.frames?a+1:c.frames-1; }`,
    ` const int fa=c.first+a, fb=c.first+b;`,
    ` Model m; m.parts.reserve(${b.parts.length});`,
    ...b.parts.map((p, i) => ` m.parts.push_back(ModelPart{${ns}::decode(${ns}::kIdx${i},sizeof(${ns}::kIdx${i})/sizeof(${ns}::kIdx${i}[0]),fa,fb,w),${cppFloat(p.color[0])},${cppFloat(p.color[1])},${cppFloat(p.color[2])},${cppFloat(p.roughness)},${cppFloat(p.metalness)},${p.textureSlot}}); // ${p.name}`),
    ` return m;`, `}`, `} // namespace ramen::forge`, ``);
  const header = L.join('\n'); const bytes = new TextEncoder().encode(header).length; const warnings: string[] = [];
  if (bytes > CPP_SOURCE_WARN_BYTES) warnings.push(`Animation source is ${(bytes / 1e6).toFixed(1)} MB; consider fewer clips or a lower bake rate.`);
  if (bytes > CPP_SOURCE_MAX_BYTES) throw new Error('Animation source too large for C++ export');
  return { header, functionName: fn, bytes, warnings };
}

export function generateAnimHarness(assetId: string, b: BakedAnim, headerName: string): string {
  const N = pascal(assetId);
  return `// GENERATED Ramen Forge animation harness for ${assetId}: every baked keyframe and every
// midpoint is decoded through the real engine headers and checked with validMesh().
#include <cmath>
#include <cstdio>
#include <cstring>
#include "gameplay/mesh.h"
#include "gameplay/visuals.h"
#include "${headerName}"
namespace { unsigned long long fnv(unsigned long long h,const void* d,std::size_t n){ const unsigned char* b=static_cast<const unsigned char*>(d); for(std::size_t i=0;i<n;i++){ h^=b[i]; h*=0x100000001b3ULL; } return h; } }
int main() {
 using namespace ramen; using namespace ramen::forge;
 int failures=0, poses=0; std::size_t vmin=~std::size_t(0), vmax=0;
 for(int c=0;c<k${N}ClipCount;c++) {
  const ForgeClip& clip=${N[0].toLowerCase() + N.slice(1)}Clip(c);
  const int steps=clip.frames*2;
  for(int s=0;s<=steps;s++) {
   const float t=clip.duration*static_cast<float>(s)/static_cast<float>(steps);
   const Model m=pose${N}(c,t); poses++;
   std::size_t v=0; for(const auto& p:m.parts) { if(!validMesh(p.mesh)) failures++; v+=p.mesh.vertices.size(); }
   if(v<vmin) vmin=v; if(v>vmax) vmax=v;
   if(v!=k${N}PoseVertices) failures++;
  }
 }
 unsigned long long h=0xcbf29ce484222325ULL;
 { const Model m=pose${N}(0,0.f); for(const auto& p:m.parts) for(const auto& v:p.mesh.vertices) { const LitVertex lv=litVertex(v,p); h=fnv(h,&lv,sizeof(lv)); } }
 char hex[17]; std::snprintf(hex,sizeof(hex),"%016llx",h);
 const bool hashOk=std::strcmp(hex,k${N}AnimCheckHash)==0; if(!hashOk) failures++;
 std::printf("{\\"clips\\":%d,\\"posesChecked\\":%d,\\"verticesMin\\":%zu,\\"verticesMax\\":%zu,\\"hash\\":\\"%s\\",\\"hashOk\\":%s,\\"failures\\":%d}\\n",k${N}ClipCount,poses,vmin,vmax,hex,hashOk?"true":"false",failures);
 return failures==0?0:1;
}
`;
}
