// Minimal, bounded Wavefront OBJ importer (geometry only: v / vt / f).
// Never executes anything; rejects oversized or malformed files.
export const OBJ_MAX_BYTES = 30 * 1024 * 1024;
export const OBJ_MAX_TRIANGLES = 200_000;

export interface ObjMesh { name: string; positions: number[]; uvs: number[]; indices: number[]; warnings: string[] }

export function parseObj(text: string, name = 'import'): ObjMesh {
  if (text.length > OBJ_MAX_BYTES) throw new Error('OBJ file too large');
  const v: number[] = [], vt: number[] = [];
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const map = new Map<string, number>(); const warnings: string[] = [];
  let line = 0;
  for (const raw of text.split(/\r?\n/)) {
    line++;
    const s = raw.trim(); if (!s || s[0] === '#') continue;
    const parts = s.split(/\s+/);
    if (parts[0] === 'v') { const xyz = parts.slice(1, 4).map(Number); if (xyz.length < 3 || xyz.some(n => !Number.isFinite(n))) throw new Error(`Bad vertex on line ${line}`); v.push(...xyz); }
    else if (parts[0] === 'vt') { const uv = parts.slice(1, 3).map(Number); vt.push(Number.isFinite(uv[0]) ? uv[0] : 0, Number.isFinite(uv[1]) ? uv[1] : 0); }
    else if (parts[0] === 'f') {
      const corners = parts.slice(1).map(tok => {
        let at = map.get(tok); if (at !== undefined) return at;
        const [vi, ti] = tok.split('/').map(x => (x ? parseInt(x, 10) : NaN));
        const nv = v.length / 3, nt = vt.length / 2;
        const pi = vi < 0 ? nv + vi : vi - 1; const ui = ti < 0 ? nt + ti : ti - 1;
        if (!(pi >= 0 && pi < nv)) throw new Error(`Bad face index on line ${line}`);
        positions.push(v[pi * 3], v[pi * 3 + 1], v[pi * 3 + 2]);
        if (ui >= 0 && ui < nt) { const fu = vt[ui * 2] - Math.floor(vt[ui * 2]), fv = vt[ui * 2 + 1] - Math.floor(vt[ui * 2 + 1]); uvs.push(fu, fv); } else uvs.push(0, 0);
        at = positions.length / 3 - 1; map.set(tok, at); return at;
      });
      for (let i = 1; i + 1 < corners.length; i++) indices.push(corners[0], corners[i], corners[i + 1]);
      if (indices.length / 3 > OBJ_MAX_TRIANGLES) throw new Error(`OBJ exceeds ${OBJ_MAX_TRIANGLES} triangles`);
    } else if (['vn', 'o', 'g', 's', 'usemtl', 'mtllib', 'l', 'p'].includes(parts[0])) { /* ignored: normals are recomputed */ }
    else warnings.push(`Ignored '${parts[0]}' on line ${line}`);
  }
  if (!indices.length) throw new Error('OBJ contains no faces');
  if (vt.some(x => x < 0 || x > 1)) warnings.push('UVs outside 0..1 were wrapped into 0..1 (engine UVs must stay in 0..1).');
  return { name, positions, uvs, indices, warnings: warnings.slice(0, 20) };
}
