// Node-side engine bridge: package export, engine contract probe, host
// harness (MSVC, real engine headers, engine flags) and Android engine-path
// check (NDK clang against app/src/main/cpp/gfx.h). Subprocesses are spawned
// with argument arrays (no shell), from application-authored sources only.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AssetDoc } from '../core/doc';
import { ASSET_ID_RE } from '../core/doc';
import { compile, DEFAULT_SETTINGS, type CompileResult, type CompileSettings } from '../core/compile';
import { generateCpp, generateEnginePathTU, generateHarness } from '../core/cpp';
import { COMPILER_VERSION, CONTRACT_VERSION, ENGINE } from '../core/engineContract';
import { atlasHash } from '../core/atlas';
import { fingerprint } from '../core/hash';
import { bakeAnimation, decodedLitHash, generateAnimCpp, generateAnimHarness, ANIM_FPS } from '../core/animExport';
import { checkClip } from '../core/anim';

export const PACKAGE_SCHEMA_VERSION = 1;

export interface RunResult { ok: boolean; code: number | null; stdout: string; stderr: string; ms: number; skipped?: string }
export interface VerifyReport {
  host?: RunResult & { parsed?: any };
  enginePath?: RunResult;
  contract?: ContractProbe;
  verified: boolean;
  summary: string[];
}
export interface ContractProbe { ok: boolean; values?: Record<string, any>; mismatches: string[]; engineFingerprint?: string; raw?: RunResult }

const sha256 = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');

export function run(cmd: string, args: string[], opts: { cwd: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; verbatim?: boolean }): Promise<RunResult> {
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, shell: false, windowsHide: true, windowsVerbatimArguments: !!opts.verbatim });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); stderr += '\n[forge] timed out'; }, opts.timeoutMs ?? 180_000);
    child.stdout.on('data', d => { if (stdout.length < 2_000_000) stdout += d; });
    child.stderr.on('data', d => { if (stderr.length < 2_000_000) stderr += d; });
    child.on('error', e => { clearTimeout(timer); resolve({ ok: false, code: null, stdout, stderr: stderr + String(e), ms: Date.now() - t0 }); });
    child.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, code, stdout, stderr, ms: Date.now() - t0 }); });
  });
}

// ---- toolchains -----------------------------------------------------------
let msvcEnvCache: NodeJS.ProcessEnv | null | undefined;
export function findVsDevCmd(): string | null {
  const roots = ['C:\\Program Files\\Microsoft Visual Studio', 'C:\\Program Files (x86)\\Microsoft Visual Studio'];
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    for (const ver of fs.readdirSync(r).sort().reverse()) for (const ed of ['Community', 'Professional', 'Enterprise', 'BuildTools']) {
      const p = path.join(r, ver, ed, 'Common7', 'Tools', 'VsDevCmd.bat');
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}
/** Capture the MSVC developer environment once (VsDevCmd + `set`), then run cl.exe directly. */
export async function msvcEnv(): Promise<NodeJS.ProcessEnv | null> {
  if (msvcEnvCache !== undefined) return msvcEnvCache;
  if (process.platform !== 'win32') return (msvcEnvCache = null);
  const dev = findVsDevCmd(); if (!dev) return (msvcEnvCache = null);
  // The command line is a fixed template around a discovered install path (no user input).
  if (/["&|<>^%]/.test(dev)) return (msvcEnvCache = null);
  const r = await run('cmd.exe', ['/d', '/s', '/c', `"call "${dev}" -arch=x64 -no_logo >nul && set"`], { cwd: process.cwd(), timeoutMs: 60_000, verbatim: true });
  if (!r.ok) return (msvcEnvCache = null);
  const env: NodeJS.ProcessEnv = {};
  for (const line of r.stdout.split(/\r?\n/)) { const i = line.indexOf('='); if (i > 0) env[line.slice(0, i)] = line.slice(i + 1); }
  return (msvcEnvCache = env);
}
export function findNdkClang(): string | null {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
  const ndkDir = path.join(sdk, 'ndk'); if (!fs.existsSync(ndkDir)) return null;
  for (const v of fs.readdirSync(ndkDir).sort().reverse()) {
    const host = process.platform === 'win32' ? 'windows-x86_64' : 'linux-x86_64';
    const exe = path.join(ndkDir, v, 'toolchains', 'llvm', 'prebuilt', host, 'bin', process.platform === 'win32' ? 'clang++.exe' : 'clang++');
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}
async function cxx(engineRoot: string, src: string, outExe: string, includes: string[], cwd: string): Promise<RunResult> {
  if (process.platform === 'win32') {
    const env = await msvcEnv();
    if (!env) return { ok: false, code: null, stdout: '', stderr: '', ms: 0, skipped: 'MSVC (VsDevCmd.bat) not found' };
    const args = ['/nologo', '/std:c++20', '/EHsc', '/W4', '/WX', '/O1', `/I${engineRoot}`, ...includes.map(i => `/I${i}`), src, `/Fe:${outExe}`, `/Fo:${outExe.replace(/\.exe$/, '.obj')}`];
    return run('cl.exe', args, { cwd, env });
  }
  return run('g++', ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-O1', `-I${engineRoot}`, ...includes.map(i => `-I${i}`), src, '-o', outExe], { cwd });
}

export function checkEngineRoot(engineRoot: string): string[] {
  const need = ['gameplay/mesh.h', 'gameplay/visuals.h', 'gameplay/render_cache.h', 'gameplay/procedural_textures.h', 'app/src/main/cpp/gfx.h'];
  return need.filter(n => !fs.existsSync(path.join(engineRoot, n)));
}

/** Fingerprint of the engine headers the contract depends on. */
export function engineFingerprint(engineRoot: string): string {
  const files = ['gameplay/mesh.h', 'gameplay/visuals.h', 'gameplay/render_cache.h', 'gameplay/procedural_textures.h', 'gameplay/shadow_map.h', 'gameplay/camera.h', 'gameplay/actor_pose.h', 'app/src/main/cpp/gfx.h'];
  const h = createHash('sha256');
  for (const f of files) { const p = path.join(engineRoot, f); h.update(f + '\0'); if (fs.existsSync(p)) h.update(fs.readFileSync(p)); }
  return h.digest('hex').slice(0, 16);
}

// ---- contract probe -------------------------------------------------------
const PROBE_SRC = `// Ramen Forge engine contract probe (application-authored).
#include <cstdio>
#include "gameplay/mesh.h"
#include "gameplay/visuals.h"
#include "gameplay/render_cache.h"
#include "gameplay/procedural_textures.h"
#include "gameplay/shadow_map.h"
#include "gameplay/camera.h"
#include <string>
int main() {
 using namespace ramen;
 const auto atlas=buildAlbedoAtlas();
 unsigned long long h=0xcbf29ce484222325ULL;
 for(unsigned char b:atlas.rgba) { h^=b; h*=0x100000001b3ULL; }
 const ModelPart part{};
 const CameraFrame cam=gameplayCameraFrame();
 const Mesh box=boxMesh(1,1,1);
 std::printf("{\\"meshVertexBytes\\":%zu,\\"litVertexBytes\\":%zu,\\"actorSlots\\":%d,\\"staticSlots\\":%d,\\"atlasSize\\":%d,\\"atlasTileCount\\":%d,\\"atlasHash\\":\\"%016llx\\",\\"defaultRoughness\\":%.4f,\\"defaultMetalness\\":%.4f,\\"defaultTextureSlot\\":%d,\\"tiltY\\":%.4f,\\"tiltZ\\":%.4f,\\"offsetY\\":%.4f,\\"sun\\":[%.4f,%.4f,%.4f],\\"shadowMapSize\\":%d,\\"boxValid\\":%s}\\n",
  sizeof(MeshVertex),sizeof(LitVertex),kRenderCacheActorSlots,kRenderCacheStaticSlots,kAtlasSize,kAtlasTileCount,h,
  part.roughness,part.metalness,part.textureSlot,cam.tiltY,cam.tiltZ,cam.offsetY,kShadowSunDir[0],kShadowSunDir[1],kShadowSunDir[2],kShadowMapSize,validMesh(box)?"true":"false");
 std::printf("---DEFINES---\\n%s",shadowShaderDefines().c_str());
 return 0;
}
`;

export async function probeContract(engineRoot: string, workDir: string): Promise<ContractProbe> {
  const missing = checkEngineRoot(engineRoot);
  if (missing.length) return { ok: false, mismatches: missing.map(m => `missing ${m} (engine contract v${CONTRACT_VERSION} needs it)`) };
  fs.mkdirSync(workDir, { recursive: true });
  const src = path.join(workDir, 'contract_probe.cpp'); fs.writeFileSync(src, PROBE_SRC);
  const exe = path.join(workDir, process.platform === 'win32' ? 'contract_probe.exe' : 'contract_probe');
  const c = await cxx(engineRoot, src, exe, [], workDir);
  if (!c.ok) return { ok: false, mismatches: [c.skipped ?? 'probe failed to compile against the engine headers'], raw: c };
  const r = await run(exe, [], { cwd: workDir });
  let values: any; try { const [json, defines] = r.stdout.split('---DEFINES---'); values = JSON.parse(json.trim()); values.shaderDefines = (defines ?? '').replace(/\r\n/g, '\n').replace(/^\n/, ''); } catch { return { ok: false, mismatches: ['probe output unreadable'], raw: r }; }
  const mm: string[] = [];
  const expect = (k: string, v: any, e: any) => { if (JSON.stringify(v) !== JSON.stringify(e)) mm.push(`${k}: engine ${JSON.stringify(v)} != forge ${JSON.stringify(e)}`); };
  expect('meshVertexBytes', values.meshVertexBytes, ENGINE.meshVertexBytes);
  expect('litVertexBytes', values.litVertexBytes, ENGINE.litVertexBytes);
  expect('actorSlots', values.actorSlots, ENGINE.renderCacheActorSlots);
  expect('staticSlots', values.staticSlots, ENGINE.renderCacheStaticSlots);
  expect('atlasSize', values.atlasSize, ENGINE.atlasSize);
  expect('atlasTileCount', values.atlasTileCount, ENGINE.atlasTileCount);
  expect('atlasHash', values.atlasHash, atlasHash());
  expect('defaultTextureSlot', values.defaultTextureSlot, ENGINE.flatTextureSlot);
  expect('tilt', [values.tiltY, values.tiltZ, values.offsetY], [ENGINE.camera.tiltY, ENGINE.camera.tiltZ, ENGINE.camera.offsetY]);
  expect('sun', values.sun, ENGINE.sunDir);
  expect('boxValid', values.boxValid, true);
  return { ok: mm.length === 0, values, mismatches: mm, engineFingerprint: engineFingerprint(engineRoot), raw: r };
}

// ---- export ---------------------------------------------------------------
export interface ExportResult {
  dir: string; compile: CompileResult; files: Record<string, string>; manifest: any; warnings: string[];
}

export function exportPackage(doc: AssetDoc, outRoot: string, opts: { settings?: CompileSettings; revision: string; thumbnailPng?: Buffer; previews?: Record<string, Buffer>; engineFingerprint?: string }): ExportResult {
  if (!ASSET_ID_RE.test(doc.assetId)) throw new Error(`Invalid asset id '${doc.assetId}'`);
  const settings = opts.settings ?? DEFAULT_SETTINGS;
  const r = compile(doc, settings);
  if (!r.ok) throw Object.assign(new Error('Asset failed validation; fix errors before export.'), { compile: r });
  const cpp = generateCpp(r, { revision: opts.revision });
  const headerName = `${doc.assetId}_model.h`;
  const dir = path.join(outRoot, `${doc.assetId}.ramenasset`);
  fs.mkdirSync(path.join(dir, 'engine'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'previews'), { recursive: true });
  const files: Record<string, string> = {};
  const write = (rel: string, data: string | Buffer) => { fs.writeFileSync(path.join(dir, rel), data); files[rel] = sha256(typeof data === 'string' ? Buffer.from(data) : data); };
  write('asset.json', JSON.stringify(doc, null, 1));
  write(`engine/${headerName}`, cpp.header);
  write(`engine/${doc.assetId}_harness.cpp`, generateHarness(r, headerName));
  write(`engine/${doc.assetId}_engine_path.cpp`, generateEnginePathTU(r, headerName));
  write('materials.json', JSON.stringify(r.parts.map(p => ({ part: p.name, partIds: p.partIds, material: p.materialId, r: p.color[0], g: p.color[1], b: p.color[2], roughness: p.roughness, metalness: p.metalness, textureSlot: p.textureSlot })), null, 1));
  // ---- animation (baked vertex keyframes), when the asset has clips
  let animInfo: any = null;
  const clips = doc.animations ?? [];
  if (clips.length) {
    const errs = clips.flatMap(c => checkClip(c).filter(x => x.severity === 'error').map(x => `${c.name}: ${x.message}`));
    if (errs.length) throw Object.assign(new Error('Animation clips have errors: ' + errs.join('; ')), { compile: r });
    const baked = bakeAnimation(doc, clips, settings);
    const animHeader = `${doc.assetId}_anim.h`;
    const gen = generateAnimCpp(doc.assetId, baked, { revision: opts.revision, checkHash: decodedLitHash(baked, 0, 0) });
    write(`engine/${animHeader}`, gen.header);
    write(`engine/${doc.assetId}_anim_harness.cpp`, generateAnimHarness(doc.assetId, baked, animHeader));
    write(`engine/${doc.assetId}_anim_engine_path.cpp`, `// GENERATED: type-checks the animated export against GpuScene::model() in gfx.h.
#include <GLES3/gl3.h>
#include <android/log.h>
#include <stdexcept>
#include "gameplay/mesh.h"
#include "gl_stats.h"
#include "gpu_clock.h"
#include "stream.h"
#include "gfx.h"
#include "${animHeader}"
void forgeAnimPathCheck_${doc.assetId}(ramen::GpuScene& gpu,float seconds) { gpu.model(ramen::forge::${gen.functionName}(0,seconds)); }
`);
    cpp.warnings.push(...gen.warnings);
    animInfo = { header: `engine/${animHeader}`, function: `ramen::forge::${gen.functionName}(int clip, float seconds)`, bytes: gen.bytes, fps: ANIM_FPS, keyframes: baked.frames, uniqueVertices: baked.unique, poseVertices: baked.engineVerticesPerFrame, perFrameUploadBytes: baked.engineVerticesPerFrame * ENGINE.litVertexBytes,
      clips: baked.clips.map(c => ({ id: c.id, name: c.name, duration: c.duration, loop: c.loop, frames: c.frames, engineState: c.engineState })), bounds: baked.bounds };
  }
  const validation = { ok: r.ok, issues: r.issues, differences: r.differences, stats: { ...r.stats, budget: r.stats.budget.id }, animation: animInfo && { clips: clips.map(c => ({ id: c.id, checks: checkClip(c) })) } };
  write('validation.json', JSON.stringify(validation, null, 1));
  if (opts.thumbnailPng) write('thumbnail.png', opts.thumbnailPng);
  for (const [k, v] of Object.entries(opts.previews ?? {})) write(`previews/${k.replace(/[^a-z0-9_-]/gi, '_')}.png`, v);
  const manifest = {
    schemaVersion: PACKAGE_SCHEMA_VERSION,
    assetId: doc.assetId, name: doc.name, category: doc.category, revision: opts.revision,
    engine: 'Ramen-Time', engineContractVersion: CONTRACT_VERSION, engineFingerprint: opts.engineFingerprint ?? null,
    compilerVersion: COMPILER_VERSION, coordinateSystem: 'Y_UP', forward: '+Z', handedness: 'right', units: 'world', origin: 'base_center',
    exportMode: 'cpp_model', cpp: { header: `engine/${headerName}`, function: `ramen::forge::${cpp.functionName}`, includes: ['gameplay/mesh.h'], bytes: cpp.bytes },
    conversion: { settings, settingsHash: r.settingsHash, sourceHash: r.sourceHash, litHash: r.litHash },
    meshes: r.parts.map((p, i) => ({ index: i, name: p.name, partIds: p.partIds, engineVertices: p.vertices.length / ENGINE.meshVertexFloats, sourceVertices: p.sourceVertices, material: p.materialId, placeholder: p.placeholder })),
    materials: Object.values(doc.materials).map(m => ({ id: m.id, name: m.name, unsupported: [m.emissive ? 'emissive' : null, m.opacity !== undefined && m.opacity < 1 ? 'opacity' : null].filter(Boolean) })),
    animations: animInfo ? [animInfo] : [],
    stats: { sourceVertices: r.stats.sourceVertices, engineVertices: r.stats.engineVertices, triangles: r.stats.triangles, parts: r.stats.parts, meshBytes: r.stats.meshBytes, gpuBytes: r.stats.gpuBytes, perFrameUploadBytes: r.stats.perFrameUploadBytes, drawPath: r.stats.drawPath },
    compatibility: { mesh: 'requires_engine_verification', material: r.differences.length > 2 ? 'lossy_documented' : 'mapped', animation: animInfo ? 'baked_keyframes_requires_call_site' : 'none_exported', binaryPackage: 'not_available_no_engine_importer' },
    provenance: doc.provenance,
    files,
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return { dir, compile: r, files, manifest, warnings: cpp.warnings };
}

/** Compile + run the export against the real engine headers; update the manifest compatibility on success. */
export async function verifyAgainstEngine(pkgDir: string, engineRoot: string, opts: { ndk?: boolean } = {}): Promise<VerifyReport> {
  const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'manifest.json'), 'utf8'));
  const id: string = manifest.assetId; if (!ASSET_ID_RE.test(id)) throw new Error('bad asset id in manifest');
  const work = path.join(pkgDir, '.build'); fs.mkdirSync(work, { recursive: true });
  const engDir = path.join(pkgDir, 'engine');
  const summary: string[] = [];
  const contract = await probeContract(engineRoot, work);
  summary.push(contract.ok ? `Engine contract v${CONTRACT_VERSION} confirmed against engine (fingerprint ${contract.engineFingerprint}).` : `Engine contract check FAILED: ${contract.mismatches.join('; ')}`);
  const exe = path.join(work, process.platform === 'win32' ? `${id}_harness.exe` : `${id}_harness`);
  const c = await cxx(engineRoot, path.join(engDir, `${id}_harness.cpp`), exe, [engDir], work);
  let host: VerifyReport['host'];
  if (!c.ok) { host = c; summary.push(c.skipped ? `Host harness skipped: ${c.skipped}` : 'Host harness FAILED to compile against the engine (see log).'); }
  else {
    const r = await run(exe, [], { cwd: work });
    let parsed: any; try { parsed = JSON.parse(r.stdout.trim()); } catch { /* reported below */ }
    host = { ...r, parsed };
    summary.push(r.ok ? `Host harness passed: ${parsed?.parts} parts, ${parsed?.vertices} vertices, validMesh() on every part, bounds match, litVertex hash ${parsed?.litHash} matches the Forge compiler.` : `Host harness FAILED: ${r.stdout.trim()} ${r.stderr.trim()}`);
  }
  let anim: (RunResult & { parsed?: any }) | undefined;
  const animSrc = path.join(engDir, `${id}_anim_harness.cpp`);
  if (fs.existsSync(animSrc)) {
    const aexe = path.join(work, process.platform === 'win32' ? `${id}_anim_harness.exe` : `${id}_anim_harness`);
    const ac = await cxx(engineRoot, animSrc, aexe, [engDir], work);
    if (!ac.ok) { anim = ac; summary.push(ac.skipped ? `Animation harness skipped: ${ac.skipped}` : 'Animation harness FAILED to compile against the engine.'); }
    else { const ar = await run(aexe, [], { cwd: work }); let parsed: any; try { parsed = JSON.parse(ar.stdout.trim()); } catch { /* reported */ } anim = { ...ar, parsed };
      summary.push(ar.ok ? `Animation harness passed: ${parsed?.clips} clips, ${parsed?.posesChecked} poses decoded through the engine headers, validMesh() on every part, ${parsed?.verticesMax} vertices per pose, decode hash matches.` : `Animation harness FAILED: ${ar.stdout.trim()}`); }
  }
  let enginePath: RunResult | undefined;
  if (opts.ndk !== false) {
    const clang = findNdkClang();
    if (!clang) { enginePath = { ok: false, code: null, stdout: '', stderr: '', ms: 0, skipped: 'Android NDK clang not found' }; summary.push('Android engine-path check skipped: NDK not found.'); }
    else {
      enginePath = await run(clang, ['--target=aarch64-linux-android26', '-std=c++20', '-fsyntax-only', '-Wall', '-Wextra', '-Werror', `-I${engineRoot}`, `-I${path.join(engineRoot, 'app', 'src', 'main', 'cpp')}`, `-I${engDir}`, path.join(engDir, `${id}_engine_path.cpp`)], { cwd: work });
      summary.push(enginePath.ok ? 'Android NDK check passed: the export type-checks against GpuScene::model() and GpuScene::cached() in gfx.h.' : 'Android NDK engine-path check FAILED (see log).');
      const animTu = path.join(engDir, `${id}_anim_engine_path.cpp`);
      if (fs.existsSync(animTu)) {
        const ap = await run(clang, ['--target=aarch64-linux-android26', '-std=c++20', '-fsyntax-only', '-Wall', '-Wextra', '-Werror', `-I${engineRoot}`, `-I${path.join(engineRoot, 'app', 'src', 'main', 'cpp')}`, `-I${engDir}`, animTu], { cwd: work });
        if (!ap.ok) { enginePath = { ...enginePath, ok: false, stderr: enginePath.stderr + ap.stderr }; summary.push('Android NDK check of the animated export FAILED.'); }
        else summary.push('Android NDK check passed for the animated export (GpuScene::model).');
      }
    }
  }
  const verified = !!(contract.ok && host?.ok && (!anim || anim.ok) && (enginePath?.ok || enginePath?.skipped));
  if (manifest.animations?.length) manifest.compatibility.animation = anim?.ok ? 'verified_host_harness_requires_call_site' : 'verification_failed';
  manifest.compatibility.mesh = verified ? 'verified_host_harness' : 'verification_failed';
  manifest.compatibility.enginePathCompile = enginePath?.ok ? 'verified_ndk_syntax' : enginePath?.skipped ? 'skipped' : 'failed';
  manifest.compatibility.engineRender = 'not_captured_requires_device_or_emulator';
  manifest.verification = { at: new Date().toISOString(), engineFingerprint: contract.engineFingerprint, summary };
  fs.writeFileSync(path.join(pkgDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  fs.writeFileSync(path.join(pkgDir, 'verification.log'), [
    '== contract probe ==', JSON.stringify(contract.values ?? {}, null, 1), contract.mismatches.join('\n'), contract.raw?.stderr ?? '',
    '== host harness ==', host?.stdout ?? '', host?.stderr ?? '',
    '== animation harness ==', anim?.stdout ?? '', anim?.stderr ?? '',
    '== android engine path ==', enginePath?.skipped ?? '', enginePath?.stdout ?? '', enginePath?.stderr ?? '',
  ].join('\n'));
  return { host, enginePath, contract, verified, summary };
}

export const docFingerprint = (doc: AssetDoc) => fingerprint(doc);

/** The engine's real GLSL (gfx.h) for the preview fixture, with defines from the engine itself. */
export function extractEngineShader(engineRoot: string, defines: string): { vertexBody: string; fragmentBody: string; defines: string; source: string } {
  const src = fs.readFileSync(path.join(engineRoot, 'app', 'src', 'main', 'cpp', 'gfx.h'), 'utf8');
  const bodies = [...src.matchAll(/R"GLSL\(([\s\S]*?)\)GLSL"/g)].map(m => m[1]);
  if (bodies.length < 2) throw new Error('Could not find the GLSL bodies in gfx.h');
  return { vertexBody: bodies[0], fragmentBody: bodies[1], defines, source: 'app/src/main/cpp/gfx.h' };
}

export const compileCxx = cxx;
