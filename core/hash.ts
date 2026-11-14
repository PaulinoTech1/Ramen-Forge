// FNV-1a 64-bit. Implemented identically in the generated C++ harness, so a
// matching hash proves the engine-side ramen::Model is bit-identical to what
// the Forge compiler produced.
const OFFSET = 0xcbf29ce484222325n, PRIME = 0x100000001b3n, MASK = 0xffffffffffffffffn;

export class Fnv64 {
  private h = OFFSET;
  bytes(b: Uint8Array) {
    let h = this.h;
    for (let i = 0; i < b.length; i++) { h ^= BigInt(b[i]); h = (h * PRIME) & MASK; }
    this.h = h; return this;
  }
  floats(f: Float32Array) { return this.bytes(new Uint8Array(f.buffer, f.byteOffset, f.byteLength)); }
  string(s: string) { return this.bytes(new TextEncoder().encode(s)); }
  hex() { return this.h.toString(16).padStart(16, '0'); }
}

/** Stable JSON (sorted keys) for content hashing of documents and settings. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableStringify(o[k])).join(',') + '}';
}

export const fingerprint = (v: unknown) => new Fnv64().string(stableStringify(v)).hex();
