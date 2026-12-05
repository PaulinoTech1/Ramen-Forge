// The compatibility compiler: editable AssetDoc -> engine triangle-list
// ramen::Model data, plus validation, performance report and content hash.
// Pure and deterministic: same document + same settings = same bytes.
import type { AssetDoc, MaterialDoc, PartDoc, Transform } from './doc';
import { blob, box, cylinder, deform, extrude, lathe, plate, tube, type IndexedMesh } from './geom';
import { resolveParts } from './resolve';
import { BUDGETS, COMPILER_VERSION, CONTRACT_VERSION, ENGINE, TEXTURE_SLOTS, type BudgetProfile } from './engineContract';
import { Fnv64, fingerprint } from './hash';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue { severity: Severity; code: string; message: string; part?: string }

export interface CompileSettings {
  lodFactor: number; // 1 = full resolution; scales generator segment counts
  mergeByMaterial: boolean; // merge parts sharing a material into one ModelPart
  budget?: string; // budget profile id; defaults to the asset category
}
export const DEFAULT_SETTINGS: CompileSettings = { lodFactor: 1, mergeByMaterial: false };

export interface CompiledPart {
  name: string;
  partIds: string[];
  materialId: string;
  color: [number, number, number];
  roughness: number; metalness: number; textureSlot: number;
  vertices: Float32Array; // ENGINE.meshVertexFloats per vertex, triangle list
  sourceVertices: number; // distinct authoring vertices before expansion
  placeholder: boolean;
}

export interface CompileStats {
  sourceVertices: number; engineVertices: number; triangles: number; parts: number;
  meshBytes: number; // sum of MeshVertex (36 B) storage on the CPU side
  gpuBytes: number; // LitVertex (60 B) packed upload
  perFrameUploadBytes: number; // dynamic path re-uploads every frame
  scratchFlushes: number; // ceil(engineVertices / 8190) on the dynamic path
  textureBytes: number; // additional texture memory (0: shared resident atlas)
  drawPath: BudgetProfile['drawPath'];
  budget: BudgetProfile;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

export interface CompileResult {
  assetId: string;
  compilerVersion: string; contractVersion: number;
  settings: CompileSettings; settingsHash: string; sourceHash: string;
  parts: CompiledPart[];
  stats: CompileStats;
  issues: Issue[];
  ok: boolean; // no errors
  litHash: string; // FNV-1a 64 over packed LitVertex bytes (matches the C++ harness)
  differences: string[]; // what will look different in the engine vs. the editor
}

// ---- transforms ----------------------------------------------------------
type M4 = number[]; // column-major 4x4
const I4 = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
/** M = T * Rx * Ry * Rz * S (three.js Euler 'XYZ'). */
export function transformMatrix(t: Transform): M4 {
  const [rx, ry, rz] = t.r.map(d => d * Math.PI / 180);
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const Rx: M4 = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
  const Ry: M4 = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const Rz: M4 = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const S: M4 = [t.s[0], 0, 0, 0, 0, t.s[1], 0, 0, 0, 0, t.s[2], 0, 0, 0, 0, 1];
  const T: M4 = I4(); T[12] = t.t[0]; T[13] = t.t[1]; T[14] = t.t[2];
  return mul(T, mul(Rx, mul(Ry, mul(Rz, S))));
}
const det3 = (m: M4) => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);

export function worldMatrices(parts: PartDoc[]): Map<string, M4> {
  const byId = new Map(parts.map(p => [p.id, p]));
  const out = new Map<string, M4>();
  const visit = (p: PartDoc, depth: number): M4 => {
    const cached = out.get(p.id); if (cached) return cached;
    const local = transformMatrix(p.transform);
    const parent = p.parent ? byId.get(p.parent) : undefined;
    const m = parent && depth < 32 && parent.id !== p.id ? mul(visit(parent, depth + 1), local) : local;
    out.set(p.id, m); return m;
  };
  for (const p of parts) visit(p, 0);
  return out;
}

// ---- generators ----------------------------------------------------------
const RES_KEYS = ['lat', 'lon', 'segments', 'sides'];
export function generate(part: PartDoc, lod = 1): IndexedMesh {
  const p: Record<string, any> = { ...part.params };
  if (lod !== 1) for (const k of RES_KEYS) if (typeof p[k] === 'number') p[k] = Math.max(3, Math.round(p[k] * lod));
  if (lod < 1 && typeof p.subdiv === 'number') p.subdiv = Math.max(1, Math.round(p.subdiv * lod));
  switch (part.kind) {
    case 'box': return box({ w: p.w ?? 1, h: p.h ?? 1, d: p.d ?? 1 });
    case 'blob': return blob({ rx: p.rx ?? 0.5, ry: p.ry ?? 0.5, rz: p.rz ?? 0.5, lat: p.lat, lon: p.lon, e1: p.e1, e2: p.e2 });
    case 'lathe': return lathe({ profile: p.profile ?? [], segments: p.segments, sx: p.sx, sz: p.sz, capBottom: p.capBottom, capTop: p.capTop });
    case 'cylinder': return cylinder({ rTop: p.rTop ?? 0.5, rBottom: p.rBottom ?? 0.5, h: p.h ?? 1, segments: p.segments, caps: p.caps });
    case 'tube': return tube({ path: p.path ?? [], radii: p.radii ?? [0.05], sides: p.sides, subdiv: p.subdiv, flatten: p.flatten, capStart: p.capStart, capEnd: p.capEnd });
    case 'extrude': return extrude({ outline: p.outline ?? [], depth: p.depth ?? 0.1 });
    case 'plate': return plate({ outline: p.outline ?? [] });
    case 'custom': return { positions: (p.positions ?? []).slice(), uvs: (p.uvs ?? []).slice(), indices: (p.indices ?? []).slice() };
  }
}

// ---- per-part compile ----------------------------------------------------
interface PartGeometry { corners: Float32Array; sourceVertices: number; degenerate: number; flipped: number; nonManifoldEdges: number; duplicateTris: number; uvClamped: number; nonFinite: number }

const key3 = (x: number, y: number, z: number) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
const f = Math.fround;
const z0 = (x: number) => (Object.is(x, -0) ? 0 : x); // C++ prints -0 as 0; keep bytes identical

export function compilePartGeometry(part: PartDoc, world: M4, lod: number): PartGeometry {
  const src = deform(generate(part, lod), part.deform);
  const nSrc = src.positions.length / 3;
  let nonFinite = 0, uvClamped = 0;
  const instances: { m: M4; mirrored: boolean }[] = [{ m: world, mirrored: false }];
  if (part.mirror) instances.push({ m: mul([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], world), mirrored: true });
  // world positions + triangles
  const P: number[] = []; const UV: number[] = []; const T: number[] = [];
  for (const inst of instances) {
    const m = inst.m; const base = P.length / 3; const flip = (det3(m) < 0);
    for (let i = 0; i < nSrc; i++) {
      const x = src.positions[i * 3], y = src.positions[i * 3 + 1], z = src.positions[i * 3 + 2];
      P.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      let u = src.uvs[i * 2] ?? 0, v = src.uvs[i * 2 + 1] ?? 0;
      if (!(u >= 0 && u <= 1) || !(v >= 0 && v <= 1)) { uvClamped++; u = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0)); v = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0)); }
      UV.push(u, v);
    }
    for (let t = 0; t + 2 < src.indices.length; t += 3) {
      const a = src.indices[t] + base, b = src.indices[t + 1] + base, c = src.indices[t + 2] + base;
      if (flip) T.push(a, c, b); else T.push(a, b, c);
    }
  }
  for (const v of P) if (!Number.isFinite(v)) nonFinite++;
  // face normals, drop degenerates
  const faces: { i: [number, number, number]; n: [number, number, number]; area: number }[] = [];
  let degenerate = 0;
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]];
    if ([a, b, c].some(i => i < 0 || i >= P.length / 3)) { degenerate++; continue; }
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 1e-10) || !Number.isFinite(len)) { degenerate++; continue; }
    faces.push({ i: [a, b, c], n: [nx / len, ny / len, nz / len], area: len / 2 });
  }
  // adjacency by position key (welds UV seams for smoothing)
  const keyOf = (i: number) => key3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const at = new Map<string, number[]>();
  faces.forEach((fc, fi) => fc.i.forEach(i => { const k = keyOf(i); const l = at.get(k); if (l) l.push(fi); else at.set(k, [fi]); }));
  const angle = part.smoothAngle ?? 40;
  const cosT = Math.cos(Math.max(0, Math.min(180, angle)) * Math.PI / 180);
  // edges for manifold / duplicate checks
  const edges = new Map<string, number>(); const triKeys = new Set<string>(); let duplicateTris = 0;
  for (const fc of faces) {
    const ks = fc.i.map(keyOf);
    const tk = [...ks].sort().join('|'); if (triKeys.has(tk)) duplicateTris++; else triKeys.add(tk);
    for (let e = 0; e < 3; e++) { const a = ks[e], b = ks[(e + 1) % 3]; const ek = a < b ? a + '/' + b : b + '/' + a; edges.set(ek, (edges.get(ek) ?? 0) + 1); }
  }
  let nonManifoldEdges = 0; for (const c of edges.values()) if (c > 2) nonManifoldEdges++;
  const F = ENGINE.meshVertexFloats;
  let minY = Infinity, maxY = -Infinity;
  if (part.shade) for (let i = 1; i < P.length; i += 3) { if (P[i] < minY) minY = P[i]; if (P[i] > maxY) maxY = P[i]; }
  const spanY = Math.max(1e-4, maxY - minY);
  const out = new Float32Array(faces.length * 3 * F);
  let o = 0, flipped = 0;
  for (const fc of faces) {
    for (const i of fc.i) {
      let nx = 0, ny = 0, nz = 0;
      if (angle <= 0) [nx, ny, nz] = fc.n;
      else for (const fj of at.get(keyOf(i))!) {
        const g = faces[fj];
        if (g.n[0] * fc.n[0] + g.n[1] * fc.n[1] + g.n[2] * fc.n[2] >= cosT - 1e-9) { nx += g.n[0] * g.area; ny += g.n[1] * g.area; nz += g.n[2] * g.area; }
      }
      let l = Math.hypot(nx, ny, nz); if (!(l > 1e-12)) { [nx, ny, nz] = fc.n; l = 1; }
      nx /= l; ny /= l; nz /= l;
      const py = P[i * 3 + 1];
      let sh = 1;
      if (part.shade) {
        const nyF = 0.5 + 0.5 * ny;
        const yRaw = Math.min(1, Math.max(0, (py - minY) / spanY));
        const yF = part.shade.invertY ? (1 - yRaw) : yRaw;
        const rawBlend = part.shade.invertY ? (0.22 * nyF + 0.78 * yF) : (0.58 * nyF + 0.42 * yF);
        const blend = rawBlend * rawBlend * (3 - 2 * rawBlend);
        sh = Math.min(1, Math.max(0, part.shade.min + (part.shade.max - part.shade.min) * blend));
      }
      out[o++] = z0(f(P[i * 3])); out[o++] = z0(f(py)); out[o++] = z0(f(P[i * 3 + 2]));
      out[o++] = z0(f(nx)); out[o++] = z0(f(ny)); out[o++] = z0(f(nz));
      out[o++] = z0(f(sh));
      out[o++] = z0(f(UV[i * 2])); out[o++] = z0(f(UV[i * 2 + 1]));
    }
  }
  // winding consistency: the geometric normal should agree with the centroid-outward direction for closed parts
  // (checked per face against the smoothed corner normals: a disagreement means a flipped triangle).
  for (let t = 0; t < faces.length; t++) {
    const fc = faces[t]; let d = 0;
    for (let c = 0; c < 3; c++) { const b = (t * 3 + c) * F; d += out[b + 3] * fc.n[0] + out[b + 4] * fc.n[1] + out[b + 5] * fc.n[2]; }
    if (d < 0) flipped++;
  }
  return { corners: out, sourceVertices: nSrc * instances.length, degenerate, flipped, nonManifoldEdges, duplicateTris, uvClamped, nonFinite };
}

/** Signed volume of a closed triangle list (positive = outward CCW winding). */
export function signedVolume(v: Float32Array): number {
  const F = ENGINE.meshVertexFloats; let s = 0;
  for (let i = 0; i < v.length; i += 3 * F) {
    const a = [v[i], v[i + 1], v[i + 2]], b = [v[i + F], v[i + F + 1], v[i + F + 2]], c = [v[i + 2 * F], v[i + 2 * F + 1], v[i + 2 * F + 2]];
    s += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return s;
}

/** Mirror of the engine's validMesh() (gameplay/mesh.h). */
export function validMeshLike(v: Float32Array): boolean {
  const F = ENGINE.meshVertexFloats, L = ENGINE.validMesh;
  if ((v.length / F) % 3 !== 0) return false;
  for (let i = 0; i < v.length; i += F) {
    const len = Math.sqrt(v[i + 3] * v[i + 3] + v[i + 4] * v[i + 4] + v[i + 5] * v[i + 5]);
    if (!(len > L.normalMin && len < L.normalMax)) return false;
    if (!(v[i + 6] >= 0 && v[i + 6] <= 1)) return false;
    if (!(v[i + 7] >= L.uvMin && v[i + 7] <= L.uvMax && v[i + 8] >= L.uvMin && v[i + 8] <= L.uvMax)) return false;
    if (!Number.isFinite(v[i]) || !Number.isFinite(v[i + 1]) || !Number.isFinite(v[i + 2])) return false;
  }
  return true;
}

export function materialToEngine(m: MaterialDoc | undefined, issues: Issue[], differences: string[], partName: string) {
  if (!m) { issues.push({ severity: 'error', code: 'material.missing', message: `Part "${partName}" references a missing material.`, part: partName }); return { color: [1, 0, 1] as [number, number, number], roughness: 0.85, metalness: 0, textureSlot: -1 }; }
  const clamp = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
  const color = m.color.map(c => f(clamp(c))) as [number, number, number];
  if (m.color.some(c => c < 0 || c > 1)) issues.push({ severity: 'warning', code: 'material.color_range', message: `Material "${m.name}" colour clamped to 0..1.` });
  const slot = TEXTURE_SLOTS[m.texture];
  if (slot === undefined) issues.push({ severity: 'error', code: 'material.texture_unsupported', message: `Material "${m.name}" texture "${m.texture}" has no engine atlas tile.` });
  if (m.emissive && m.emissive > 0) {
    const msg = `Material "${m.name}": emissive glow is not supported by the engine shader; it will render as lit base colour only.`;
    issues.push({ severity: 'warning', code: 'material.emissive_unsupported', message: msg }); differences.push(msg);
  }
  if (m.opacity !== undefined && m.opacity < 1) {
    const msg = `Material "${m.name}": transparency (opacity ${m.opacity}) is not supported for models; it will render fully opaque.`;
    issues.push({ severity: 'warning', code: 'material.opacity_unsupported', message: msg }); differences.push(msg);
  }
  return { color, roughness: f(clamp(m.roughness)), metalness: f(clamp(m.metalness)), textureSlot: slot ?? -1 };
}

export function compile(doc: AssetDoc, settings: CompileSettings = DEFAULT_SETTINGS, opts: { pose?: unknown } = {}): CompileResult {
  const issues: Issue[] = []; const differences: string[] = [];
  const budget = BUDGETS[settings.budget ?? doc.category] ?? BUDGETS.prop;
  let parts: PartDoc[] = [];
  try { parts = resolveParts(doc, opts.pose).filter(p => !p.hidden); }
  catch (e: any) { issues.push({ severity: 'error', code: 'template.error', message: String(e?.message ?? e) }); }
  const ids = new Set<string>();
  for (const p of parts) { if (ids.has(p.id)) issues.push({ severity: 'error', code: 'part.duplicate_id', message: `Duplicate part id "${p.id}".`, part: p.name }); ids.add(p.id); }
  const worlds = worldMatrices(parts);
  const lod = Math.min(1, Math.max(0.2, settings.lodFactor || 1));
  const compiled: CompiledPart[] = [];
  for (const p of parts) {
    const g = compilePartGeometry(p, worlds.get(p.id)!, lod);
    const mat = materialToEngine(doc.materials[p.material], issues, differences, p.name);
    if (g.nonFinite) issues.push({ severity: 'error', code: 'geom.non_finite', message: `${g.nonFinite} non-finite coordinates.`, part: p.name });
    if (g.degenerate) issues.push({ severity: 'info', code: 'geom.degenerate_removed', message: `${g.degenerate} degenerate triangle(s) removed.`, part: p.name });
    if (g.flipped) issues.push({ severity: 'warning', code: 'geom.winding', message: `${g.flipped} triangle(s) disagree with their smoothed normal (inconsistent winding or very sharp folds).`, part: p.name });
    if (g.nonManifoldEdges) issues.push({ severity: 'warning', code: 'geom.non_manifold', message: `${g.nonManifoldEdges} non-manifold edge(s).`, part: p.name });
    if (g.duplicateTris) issues.push({ severity: 'warning', code: 'geom.duplicate', message: `${g.duplicateTris} duplicate triangle(s).`, part: p.name });
    if (g.uvClamped) issues.push({ severity: 'warning', code: 'geom.uv_clamped', message: `${g.uvClamped} UV coordinate(s) outside 0..1 were clamped.`, part: p.name });
    if (g.corners.length === 0) { issues.push({ severity: 'warning', code: 'geom.empty', message: 'Part produced no triangles and is skipped.', part: p.name }); continue; }
    compiled.push({ name: p.name, partIds: [p.id], materialId: p.material, ...mat, vertices: g.corners, sourceVertices: g.sourceVertices, placeholder: !!p.placeholder });
  }
  let outParts = compiled;
  if (settings.mergeByMaterial) {
    const groups = new Map<string, CompiledPart>();
    outParts = [];
    for (const c of compiled) {
      const k = c.materialId + '|' + c.placeholder;
      const g = groups.get(k);
      if (!g) { const n = { ...c, partIds: [...c.partIds] }; groups.set(k, n); outParts.push(n); continue; }
      const v = new Float32Array(g.vertices.length + c.vertices.length); v.set(g.vertices); v.set(c.vertices, g.vertices.length);
      g.vertices = v; g.partIds.push(...c.partIds); g.sourceVertices += c.sourceVertices; g.name = doc.materials[c.materialId]?.name ?? g.name;
    }
    if (doc.category === 'character') issues.push({ severity: 'warning', code: 'merge.actor_tags', message: 'Merging parts changes part indices; player actor pose tags (actor_pose.h) are index based.' });
  }
  // stats
  const F = ENGINE.meshVertexFloats;
  let src = 0, eng = 0;
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const c of outParts) {
    src += c.sourceVertices; eng += c.vertices.length / F;
    for (let i = 0; i < c.vertices.length; i += F) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c.vertices[i + k]); max[k] = Math.max(max[k], c.vertices[i + k]); }
    if (!validMeshLike(c.vertices)) issues.push({ severity: 'error', code: 'engine.validMesh', message: 'Fails the engine validMesh() rules.', part: c.name });
  }
  if (!outParts.length) { issues.push({ severity: 'error', code: 'asset.empty', message: 'Asset has no geometry.' }); min.fill(0); max.fill(0); }
  const stats: CompileStats = {
    sourceVertices: src, engineVertices: eng, triangles: eng / 3, parts: outParts.length,
    meshBytes: eng * ENGINE.meshVertexBytes, gpuBytes: eng * ENGINE.litVertexBytes,
    perFrameUploadBytes: budget.drawPath === 'dynamic' ? eng * ENGINE.litVertexBytes : 0,
    scratchFlushes: Math.ceil(eng / ENGINE.scratchVertices), textureBytes: 0,
    drawPath: budget.drawPath, budget, bounds: { min, max },
  };
  // budget + engine limits
  if (eng > ENGINE.staticCacheVertexLimit) issues.push({ severity: 'error', code: 'engine.cache_limit', message: `${eng} engine vertices exceed the ${ENGINE.staticCacheVertexLimit}-vertex static cache limit (GpuScene::cached throws).` });
  if (eng > budget.hardVertices) issues.push({ severity: 'error', code: 'budget.hard', message: `${eng} engine vertices exceed the ${budget.label} hard limit of ${budget.hardVertices}. Lower the LOD factor or simplify.` });
  else if (eng > budget.targetVertices) issues.push({ severity: 'warning', code: 'budget.target', message: `${eng} engine vertices exceed the documented ${budget.label} budget of ${budget.targetVertices}. ${budget.note}` });
  const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (extent > budget.maxExtent) issues.push({ severity: 'warning', code: 'asset.extent', message: `Largest dimension ${extent.toFixed(2)} exceeds the ${budget.label} guide of ${budget.maxExtent} world units.` });
  if (outParts.length && Math.abs(min[1]) > 0.05) issues.push({ severity: 'warning', code: 'asset.origin', message: `Base is at y=${min[1].toFixed(3)}; engine kit convention is base at y=0.` });
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  if (outParts.length && (Math.abs(cx) > 0.25 * Math.max(1, max[0] - min[0]) || Math.abs(cz) > 0.25 * Math.max(1, max[2] - min[2]))) issues.push({ severity: 'warning', code: 'asset.origin_xz', message: `Origin is off-centre (bounds centre x=${cx.toFixed(2)}, z=${cz.toFixed(2)}).` });
  // forward check: facial parts should be on the +z side of the asset centre
  const frontRoles = new Set(['face', 'beak', 'eye', 'front']);
  const fr = parts.filter(p => p.role && frontRoles.has(p.role));
  if (fr.length && outParts.length) {
    const z = fr.reduce((s, p) => s + (worlds.get(p.id)![14]), 0) / fr.length;
    if (z <= cz) issues.push({ severity: 'warning', code: 'asset.forward', message: 'Facial parts are not on the +Z side: the engine expects models to face +Z.' });
  }
  if (doc.category === 'character' && outParts.length > 11) issues.push({ severity: 'info', code: 'actor.tag_layout', message: `${outParts.length} parts. The resident player path (gfx.h + actor_pose.h) poses parts by index 0-10 with one colour per part, so this multi-colour model draws correctly through GpuScene::model() (dynamic, posed per frame in C++); using the resident actor cache would need an approved per-part tag table in the engine.` });
  const ph = outParts.filter(p => p.placeholder);
  if (ph.length) issues.push({ severity: 'warning', code: 'asset.placeholder', message: `${ph.length} part(s) are marked placeholder geometry (not final art).` });
  differences.push('Engine lighting is a 3-band toon sun + ambient + rim + small Blinn-Phong term; the editor "Shaded" view is an approximation. Use "Engine shader" view to see the engine GLSL.');
  if (outParts.some(p => p.textureSlot >= 0)) differences.push('Textured parts use the engine\'s procedural 256x256 atlas tiles (detail maps tinted by the base colour).');
  // hash over packed LitVertex, identical to the C++ harness
  const h = new Fnv64();
  for (const c of outParts) h.floats(packLit(c));
  return {
    assetId: doc.assetId, compilerVersion: COMPILER_VERSION, contractVersion: CONTRACT_VERSION,
    settings, settingsHash: fingerprint({ settings, COMPILER_VERSION, CONTRACT_VERSION }), sourceHash: fingerprint(doc),
    parts: outParts, stats, issues, ok: !issues.some(i => i.severity === 'error'), litHash: h.hex(), differences,
  };
}

/** Pack a compiled part exactly like gameplay/visuals.h litVertex(v, part). */
export function packLit(c: CompiledPart): Float32Array {
  const F = ENGINE.meshVertexFloats, L = ENGINE.litVertexFloats, n = c.vertices.length / F;
  const out = new Float32Array(n * L);
  for (let i = 0; i < n; i++) {
    const s = i * F, d = i * L;
    for (let k = 0; k < 6; k++) out[d + k] = c.vertices[s + k];
    out[d + 6] = c.color[0]; out[d + 7] = c.color[1]; out[d + 8] = c.color[2];
    out[d + 9] = c.vertices[s + 6]; out[d + 10] = c.vertices[s + 7]; out[d + 11] = c.vertices[s + 8];
    out[d + 12] = c.textureSlot; out[d + 13] = c.roughness; out[d + 14] = c.metalness;
  }
  return out;
}
