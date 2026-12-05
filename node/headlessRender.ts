// Zero-dependency pure-TypeScript headless 3D software rasterizer & PNG writer.
// Enables AI agents, CLI tools, and CI pipelines on any OS (Linux/Windows/macOS,
// no GPU/Electron/X11 required) to render multi-angle visual QA turnarounds of
// compiled Ramen Forge meshes with Ramen Time's exact sun lighting, PBR specular,
// rim light, and MeshVertex.shade baked AO.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import type { CompileResult } from '../core/compile';
import { ENGINE } from '../core/engineContract';

export interface RenderViewSpec {
  label: string;
  yawDeg: number;
  pitchDeg: number;
}

export const DEFAULT_TURNAROUND_VIEWS: RenderViewSpec[] = [
  { label: 'front_3q', yawDeg: -32, pitchDeg: 14 },
  { label: 'side', yawDeg: -88, pitchDeg: 10 },
  { label: 'right_3q', yawDeg: 38, pitchDeg: 14 },
  { label: 'rear_3q', yawDeg: 145, pitchDeg: 16 },
];

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

export function encodePngRgb(width: number, height: number, rgb: Uint8Array): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // filter None
    raw.set(rgb.subarray(y * stride, y * stride + stride), dst + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

export function renderViewRgb(
  compiled: CompileResult,
  yawDeg: number,
  pitchDeg: number,
  size = 320,
  bg: [number, number, number] = [18, 21, 29],
): Uint8Array {
  const img = new Uint8Array(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    img[i * 3] = bg[0]; img[i * 3 + 1] = bg[1]; img[i * 3 + 2] = bg[2];
  }
  const zbuf = new Float32Array(size * size);
  zbuf.fill(-1e9);

  const bmin = compiled.stats.bounds.min, bmax = compiled.stats.bounds.max;
  const cx = (bmin[0] + bmax[0]) * 0.5, cy = (bmin[1] + bmax[1]) * 0.5, cz = (bmin[2] + bmax[2]) * 0.5;
  const extent = Math.max(1e-4, Math.hypot(bmax[0] - bmin[0], bmax[1] - bmin[1], bmax[2] - bmin[2]));
  const scale = (size * 0.80) / extent;

  const yr = (yawDeg * Math.PI) / 180, pr = (pitchDeg * Math.PI) / 180;
  const cosY = Math.cos(yr), sinY = Math.sin(yr), cosP = Math.cos(pr), sinP = Math.sin(pr);
  // R = Rx(pitch) * Ry(yaw)
  const r00 = cosY, r01 = 0, r02 = sinY;
  const r10 = sinP * sinY, r11 = cosP, r12 = -sinP * cosY;
  const r20 = -cosP * sinY, r21 = sinP, r22 = cosP * cosY;

  const sLen = Math.hypot(...ENGINE.sunDir) || 1;
  const slx = ENGINE.sunDir[0] / sLen, sly = ENGINE.sunDir[1] / sLen, slz = ENGINE.sunDir[2] / sLen;
  const lx = r00 * slx + r01 * sly + r02 * slz;
  const ly = r10 * slx + r11 * sly + r12 * slz;
  const lz = r20 * slx + r21 * sly + r22 * slz;
  const hx0 = lx, hy0 = ly, hz0 = lz + 1;
  const hLen = Math.hypot(hx0, hy0, hz0) || 1;
  const hx = hx0 / hLen, hy = hy0 / hLen, hz = hz0 / hLen;

  const F = ENGINE.meshVertexFloats;
  const half = size * 0.5, halfY = size * 0.52;
  const sx = [0, 0, 0], sy = [0, 0, 0], sz = [0, 0, 0];
  const cr = [0, 0, 0], cg = [0, 0, 0], cb = [0, 0, 0];

  for (const part of compiled.parts) {
    const v = part.vertices;
    const col = part.color;
    const rough = part.roughness;
    const metal = part.metalness;
    const shininess = Math.min(96, Math.max(4, 64 * (1 - rough) * (1 - rough) + 4));
    const specStrength = (0.30 + 0.68 * metal) * (1 - rough * 0.65);

    for (let t = 0; t + 3 * F <= v.length; t += 3 * F) {
      for (let k = 0; k < 3; k++) {
        const o = t + k * F;
        const px = v[o] - cx, py = v[o + 1] - cy, pz = v[o + 2] - cz;
        const vx = r00 * px + r01 * py + r02 * pz;
        const vy = r10 * px + r11 * py + r12 * pz;
        const vz = r20 * px + r21 * py + r22 * pz;
        sx[k] = vx * scale + half;
        sy[k] = -vy * scale + halfY;
        sz[k] = vz;

        let nx = r00 * v[o + 3] + r01 * v[o + 4] + r02 * v[o + 5];
        let ny = r10 * v[o + 3] + r11 * v[o + 4] + r12 * v[o + 5];
        let nz = r20 * v[o + 3] + r21 * v[o + 4] + r22 * v[o + 5];
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }

        const shade = v[o + 6];
        const ndotl = Math.max(0, nx * lx + ny * ly + nz * lz);
        const ndoth = Math.max(0, nx * hx + ny * hy + nz * hz);
        const hemi = 0.28 + 0.14 * (ny * 0.5 + 0.5);
        const rim = Math.pow(1 - Math.min(1, Math.max(0, nz)), 2.5) * 0.22;
        const spec = Math.pow(ndoth, shininess) * specStrength * (0.5 + 0.5 * shade);
        const diff = hemi + 0.80 * ndotl;

        cr[k] = Math.min(1, Math.max(0, col[0] * shade * diff + (col[0] * metal + (1 - metal)) * spec + 0.80 * rim));
        cg[k] = Math.min(1, Math.max(0, col[1] * shade * diff + (col[1] * metal + (1 - metal)) * spec + 0.90 * rim));
        cb[k] = Math.min(1, Math.max(0, col[2] * shade * diff + (col[2] * metal + (1 - metal)) * spec + 1.00 * rim));
      }

      const minx = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2])));
      const maxx = Math.min(size - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
      const miny = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2])));
      const maxy = Math.min(size - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
      if (minx > maxx || miny > maxy) continue;

      const denom = (sy[1] - sy[2]) * (sx[0] - sx[2]) + (sx[2] - sx[1]) * (sy[0] - sy[2]);
      if (Math.abs(denom) < 1e-6) continue;
      const invD = 1 / denom;

      for (let py = miny; py <= maxy; py++) {
        const y = py + 0.5;
        const rowOff = py * size;
        for (let px = minx; px <= maxx; px++) {
          const x = px + 0.5;
          const w0 = ((sy[1] - sy[2]) * (x - sx[2]) + (sx[2] - sx[1]) * (y - sy[2])) * invD;
          if (w0 < -1e-4) continue;
          const w1 = ((sy[2] - sy[0]) * (x - sx[2]) + (sx[0] - sx[2]) * (y - sy[2])) * invD;
          if (w1 < -1e-4) continue;
          const w2 = 1 - w0 - w1;
          if (w2 < -1e-4) continue;
          const z = w0 * sz[0] + w1 * sz[1] + w2 * sz[2];
          const idx = rowOff + px;
          if (z > zbuf[idx]) {
            zbuf[idx] = z;
            const p3 = idx * 3;
            img[p3] = Math.round((w0 * cr[0] + w1 * cr[1] + w2 * cr[2]) * 255);
            img[p3 + 1] = Math.round((w0 * cg[0] + w1 * cg[1] + w2 * cg[2]) * 255);
            img[p3 + 2] = Math.round((w0 * cb[0] + w1 * cb[1] + w2 * cb[2]) * 255);
          }
        }
      }
    }
  }
  return img;
}

/** Render a multi-view grid PNG (e.g. 2x2 turnaround) directly to disk. */
export function renderTurnaroundPng(
  compiled: CompileResult,
  outPath: string,
  views: RenderViewSpec[] = DEFAULT_TURNAROUND_VIEWS,
  cellSize = 320,
): { outPath: string; width: number; height: number; bytes: number } {
  const cols = views.length === 1 ? 1 : 2;
  const rows = Math.ceil(views.length / cols);
  const W = cols * cellSize, H = rows * cellSize;
  const sheet = new Uint8Array(W * H * 3);
  sheet.fill(16);

  views.forEach((vw, idx) => {
    const r = Math.floor(idx / cols), c = idx % cols;
    const cell = renderViewRgb(compiled, vw.yawDeg, vw.pitchDeg, cellSize);
    for (let y = 0; y < cellSize; y++) {
      const srcOff = y * cellSize * 3;
      const dstOff = ((r * cellSize + y) * W + c * cellSize) * 3;
      sheet.set(cell.subarray(srcOff, srcOff + cellSize * 3), dstOff);
    }
  });

  const png = encodePngRgb(W, H, sheet);
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, png);
  return { outPath: path.resolve(outPath), width: W, height: H, bytes: png.length };
}
