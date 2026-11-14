// Builds and drives the engine runtime host (core/engineHost.ts). The host is
// compiled against the configured Ramen Time checkout with the engine's flags,
// cached by content hash, and spoken to over stdin/stdout (no shell, no network).
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AssetDoc } from '../core/doc';
import { ASSET_ID_RE } from '../core/doc';
import { generateEngineHost } from '../core/engineHost';
import { exportPackage, compileCxx, engineFingerprint } from './bridge';
import { fingerprint } from '../core/hash';

export interface HostInfo { protocol: number; asset: string; staticVertices: number; poseVertices?: number; clips: { id: string; duration: number; loop: boolean; frames: number }[]; meshVertexBytes: number; litVertexBytes: number }

export class EngineHost {
  private proc: ChildProcessWithoutNullStreams; private buf = Buffer.alloc(0);
  private waiting: { resolve: (b: { tag: string; data: Buffer }) => void; reject: (e: Error) => void }[] = [];
  private chain: Promise<unknown> = Promise.resolve(); dead = false;
  constructor(public exe: string, public key: string) {
    this.proc = spawn(exe, [], { shell: false, windowsHide: true, cwd: path.dirname(exe) });
    this.proc.stdout.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); this.drain(); });
    const fail = (e: Error) => { this.dead = true; for (const w of this.waiting.splice(0)) w.reject(e); };
    this.proc.on('exit', c => fail(new Error(`engine host exited (${c})`)));
    this.proc.on('error', e => fail(e));
  }
  private drain() {
    while (this.buf.length >= 8 && this.waiting.length) {
      const len = this.buf.readUInt32LE(4); if (this.buf.length < 8 + len) return;
      const tag = this.buf.subarray(0, 4).toString('latin1'); const data = Buffer.from(this.buf.subarray(8, 8 + len));
      this.buf = this.buf.subarray(8 + len); this.waiting.shift()!.resolve({ tag, data });
    }
  }
  private ask(line: string): Promise<{ tag: string; data: Buffer }> {
    const run = () => new Promise<{ tag: string; data: Buffer }>((resolve, reject) => {
      if (this.dead) return reject(new Error('engine host is not running'));
      this.waiting.push({ resolve, reject }); this.proc.stdin.write(line + '\n'); this.drain();
    });
    const p = this.chain.then(run, run); this.chain = p.catch(() => undefined); return p;
  }
  async info(): Promise<HostInfo> { const r = await this.ask('info'); if (r.tag !== 'RFJ1') throw new Error('bad info frame'); return JSON.parse(r.data.toString('utf8')); }
  async pose(clip: number, t: number, x: number, z: number, rot: number) { return this.vertices(await this.ask(`pose ${clip | 0} ${num(t)} ${num(x)} ${num(z)} ${num(rot)}`)); }
  async staticModel(x: number, z: number, rot: number) { return this.vertices(await this.ask(`static ${num(x)} ${num(z)} ${num(rot)}`)); }
  async egg(x: number, y: number, z: number) { return this.vertices(await this.ask(`egg ${num(x)} ${num(y)} ${num(z)}`)); }
  private vertices(r: { tag: string; data: Buffer }) { if (r.tag !== 'RFV1') throw new Error('bad vertex frame'); return r.data; }
  stop() { if (!this.dead) { try { this.proc.stdin.write('quit\n'); } catch { /* closed */ } setTimeout(() => this.proc.kill(), 500); } this.dead = true; }
}
const num = (x: number) => (Number.isFinite(x) ? x.toFixed(5) : '0');

/** Export a private preview package (never the user's real export) and compile the host. */
export async function buildEngineHost(doc: AssetDoc, engineRoot: string, workRoot: string): Promise<{ exe: string; key: string; reused: boolean; log: string }> {
  if (!ASSET_ID_RE.test(doc.assetId)) throw new Error('bad asset id');
  const dir = path.join(workRoot, doc.assetId);
  const key = createHash('sha256').update(fingerprint(doc) + engineFingerprint(engineRoot) + 'host1').digest('hex').slice(0, 16);
  const exe = path.join(dir, process.platform === 'win32' ? `host_${key}.exe` : `host_${key}`);
  if (fs.existsSync(exe)) return { exe, key, reused: true, log: '' };
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ex = exportPackage(doc, dir, { revision: `engine-preview-${key}` });
  const eng = path.join(ex.dir, 'engine');
  const animHeader = fs.existsSync(path.join(eng, `${doc.assetId}_anim.h`)) ? `${doc.assetId}_anim.h` : undefined;
  const src = path.join(eng, `${doc.assetId}_engine_host.cpp`);
  fs.writeFileSync(src, generateEngineHost(doc.assetId, { modelHeader: `${doc.assetId}_model.h`, animHeader }));
  const r = await compileCxx(engineRoot, src, exe, [eng], dir);
  if (!r.ok) throw new Error(r.skipped ? `Cannot build the engine host: ${r.skipped}` : `Engine host failed to compile against the engine:\n${(r.stdout + r.stderr).slice(0, 3000)}`);
  return { exe, key, reused: false, log: r.stdout };
}
