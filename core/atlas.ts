// TypeScript port of gameplay/procedural_textures.h buildAlbedoAtlas(), with
// float32 arithmetic emulated step by step. The engine contract probe compares
// atlasHash() against the C++ atlas, so the preview fixture uses the same bytes.
import { Fnv64 } from './hash';
const f = Math.fround;
const S = 256, TILE = 64, PER = 4, COUNT = 8;

export function texHash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x >>> 0, 73856093) ^ Math.imul(y >>> 0, 19349663) ^ Math.imul(seed >>> 0, 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0; h = Math.imul(h, 0x5bd1e995) >>> 0; h = (h ^ (h >>> 15)) >>> 0;
  return f(f(h % 1000) / 1000);
}
const byte = (v: number) => Math.trunc(f(f(Math.min(1, Math.max(0, v))) * 255));
const add = (a: number, b: number) => f(f(a) + f(b));
const mul = (a: number, b: number) => f(f(a) * f(b));
const sinf = (a: number) => f(Math.sin(f(a)));

export function buildAlbedoAtlas(): Uint8Array {
  const px = new Uint8Array(S * S * 4).fill(255);
  const put = (x: number, y: number, r: number, g: number, b: number) => { const at = (y * S + x) * 4; px[at] = byte(r); px[at + 1] = byte(g); px[at + 2] = byte(b); px[at + 3] = 255; };
  for (let tile = 0; tile < COUNT; tile++) {
    const ox = (tile % PER) * TILE, oy = Math.floor(tile / PER) * TILE;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      let lum: number;
      switch (tile) {
        case 0: { // brick
          const mortar = y % 8 === 0; const course = Math.floor(y / 8);
          const joint = (x + (course % 2) * 8) % 16 === 0;
          lum = mortar ? f(0.55) : add(0.88, mul(0.12, texHash(Math.floor(x / 16), course, 11)));
          if (joint && !mortar) lum = f(0.6);
          put(ox + x, oy + y, lum, lum, lum); break;
        }
        case 1: lum = add(0.92, mul(f(texHash(x, y, 23) - f(0.5)), 0.16)); if (texHash(Math.floor(x / 4), Math.floor(y / 4), 29) > f(0.93)) lum = f(0.7); put(ox + x, oy + y, lum, lum, lum); break;
        case 2: lum = add(0.9, mul(0.08, sinf(add(mul(x, 0.5), mul(texHash(0, y, 31), 2))))); if (x % 16 === 0) lum = f(0.6); put(ox + x, oy + y, lum, mul(lum, 0.96), mul(lum, 0.9)); break;
        case 3: lum = f(add(0.92, mul(0.06, sinf(add(mul(y, 1.7), mul(texHash(x, 0, 37), 3))))) - mul(y, 0.001)); put(ox + x, oy + y, lum, lum, lum); break;
        case 4: lum = add(add(0.88, mul(f(texHash(x, y, 41) - f(0.5)), 0.2)), mul(f(texHash(Math.floor(x / 8), Math.floor(y / 8), 43) - f(0.5)), 0.12)); put(ox + x, oy + y, lum, lum, lum); break;
        case 5: lum = add(add(0.85, mul(0.1, sinf(mul(y, 0.35)))), mul(0.05, f(texHash(x, y, 47) - f(0.5)))); put(ox + x, oy + y, mul(lum, 0.75), mul(lum, 0.95), lum); break;
        case 6: lum = add(add(0.55, mul(0.45, texHash(x, y, 53) > f(0.7) ? 1 : 0)), mul(0.1, f(texHash(Math.floor(x / 2), Math.floor(y / 2), 59) - f(0.5)))); put(ox + x, oy + y, mul(lum, 0.6), lum, mul(lum, 0.55)); break;
        default: { lum = add(0.75, f(mul(0.25, y) / f(63))); const k = (x + y) % 64; if (k > 28 && k < 34) lum = Math.min(1, add(lum, 0.2)); put(ox + x, oy + y, mul(lum, 0.9), mul(lum, 0.95), lum); }
      }
    }
  }
  return px;
}

let cached: string | undefined;
export function atlasHash(): string { return cached ??= new Fnv64().bytes(buildAlbedoAtlas()).hex(); }
