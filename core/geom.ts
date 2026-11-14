// Authoring geometry: indexed meshes (positions, uvs, triangle indices).
// Normals are NOT authored here: the compiler derives per-corner normals
// after deformation and transform (autosmooth), which is what the engine's
// triangle-list MeshVertex needs. Everything is deterministic.
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export interface IndexedMesh {
  positions: number[]; // xyz triplets
  uvs: number[]; // uv pairs, 0..1
  indices: number[]; // CCW-outward triangles
}

export const emptyMesh = (): IndexedMesh => ({ positions: [], uvs: [], indices: [] });

export function vertexCount(m: IndexedMesh) { return m.positions.length / 3; }
export function triangleCount(m: IndexedMesh) { return m.indices.length / 3; }

function push(m: IndexedMesh, x: number, y: number, z: number, u: number, v: number) {
  m.positions.push(x, y, z); m.uvs.push(clamp01(u), clamp01(v));
  return m.positions.length / 3 - 1;
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function appendMesh(a: IndexedMesh, b: IndexedMesh): IndexedMesh {
  const base = vertexCount(a);
  return {
    positions: a.positions.concat(b.positions),
    uvs: a.uvs.concat(b.uvs),
    indices: a.indices.concat(b.indices.map(i => i + base)),
  };
}

// ---- generators -----------------------------------------------------------

/** Axis-aligned box, w/h/d full sizes, centred. Hard edges (24 vertices). */
export function box(p: { w: number; h: number; d: number }): IndexedMesh {
  const m = emptyMesh(); const hx = p.w / 2, hy = p.h / 2, hz = p.d / 2;
  // each face: normal axis, u axis, v axis
  const faces: [Vec3, Vec3, Vec3][] = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ];
  for (const [n, uA, vA] of faces) {
    const base = vertexCount(m);
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = (n[0] + uA[0] * su + vA[0] * sv) * hx;
      const y = (n[1] + uA[1] * su + vA[1] * sv) * hy;
      const z = (n[2] + uA[2] * su + vA[2] * sv) * hz;
      push(m, x, y, z, (su + 1) / 2, (sv + 1) / 2);
    }
    m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return m;
}

const sgnPow = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);

/**
 * Superellipsoid: e1 (latitude) / e2 (longitude) exponents. 1/1 = ellipsoid,
 * <1 = boxier, >1 = pinched. Optional flatBottom clips the lower pole.
 */
export function blob(p: { rx: number; ry: number; rz: number; lat?: number; lon?: number; e1?: number; e2?: number }): IndexedMesh {
  const lat = Math.max(3, Math.round(p.lat ?? 8)), lon = Math.max(3, Math.round(p.lon ?? 12));
  const e1 = p.e1 ?? 1, e2 = p.e2 ?? 1;
  const m = emptyMesh();
  for (let i = 0; i <= lat; i++) {
    const t = -Math.PI / 2 + Math.PI * i / lat; // -pi/2 bottom .. pi/2 top
    for (let j = 0; j <= lon; j++) {
      const ph = -Math.PI + 2 * Math.PI * j / lon;
      const ct = sgnPow(Math.cos(t), e1), st = sgnPow(Math.sin(t), e1);
      const x = p.rx * ct * sgnPow(Math.sin(ph), e2);
      const z = p.rz * ct * sgnPow(Math.cos(ph), e2);
      const y = p.ry * st;
      push(m, x, y, z, j / lon, i / lat);
    }
  }
  const row = lon + 1;
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    if (i > 0) m.indices.push(a, b, d);
    if (i < lat - 1) m.indices.push(a, d, c);
  }
  return m;
}

/**
 * Lathe: revolve a profile of [radius, y] points (bottom to top) around Y.
 * Radius 0 points become poles. Optional elliptical cross-section (sx, sz),
 * partial sweep (arc in degrees, centred on +z).
 */
export function lathe(p: { profile: Vec2[]; segments?: number; sx?: number; sz?: number; capBottom?: boolean; capTop?: boolean }): IndexedMesh {
  const seg = Math.max(3, Math.round(p.segments ?? 12));
  const prof = p.profile; const sx = p.sx ?? 1, sz = p.sz ?? 1;
  const m = emptyMesh();
  if (prof.length < 2) return m;
  // arc-length v
  const len: number[] = [0];
  for (let i = 1; i < prof.length; i++) len.push(len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const total = len[len.length - 1] || 1;
  for (let i = 0; i < prof.length; i++) {
    for (let j = 0; j <= seg; j++) {
      const a = 2 * Math.PI * j / seg;
      const r = prof[i][0];
      push(m, Math.sin(a) * r * sx, prof[i][1], Math.cos(a) * r * sz, j / seg, len[i] / total);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    // ring order: increasing angle goes from +z toward +x (counter-clockwise seen from +y is reversed), so
    // outward CCW quad is (a, b, d) / (a, d, c) when profile goes upward.
    if (prof[i][0] > 1e-9) m.indices.push(a, b, d);
    if (prof[i + 1][0] > 1e-9) m.indices.push(a, d, c);
  }
  const cap = (k: number, up: boolean) => {
    const r = prof[k][0]; if (r <= 1e-9) return;
    const c = push(m, 0, prof[k][1], 0, 0.5, 0.5);
    const ring: number[] = [];
    for (let j = 0; j <= seg; j++) {
      const a = 2 * Math.PI * j / seg;
      ring.push(push(m, Math.sin(a) * r * sx, prof[k][1], Math.cos(a) * r * sz, 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2));
    }
    for (let j = 0; j < seg; j++) up ? m.indices.push(c, ring[j], ring[j + 1]) : m.indices.push(c, ring[j + 1], ring[j]);
  };
  if (p.capBottom) cap(0, false);
  if (p.capTop) cap(prof.length - 1, true);
  return m;
}

export function cylinder(p: { rTop: number; rBottom: number; h: number; segments?: number; caps?: boolean }): IndexedMesh {
  return lathe({ profile: [[p.rBottom, -p.h / 2], [p.rTop, p.h / 2]], segments: p.segments, capBottom: p.caps !== false, capTop: p.caps !== false });
}

/** Catmull-Rom resample of a polyline (for smooth tubes). */
export function smoothPath(pts: Vec3[], subdiv: number): Vec3[] {
  if (pts.length < 3 || subdiv <= 1) return pts;
  const out: Vec3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < subdiv; s++) {
      const t = s / subdiv, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)) as Vec3);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Tube swept along a path with per-point radii (interpolated). Parallel
 * transport frames, so it does not twist. Radius 0 at an end = pointed tip.
 * flatten < 1 squashes the cross-section along the frame's binormal (ribbons, feathers).
 */
export function tube(p: { path: Vec3[]; radii: number[]; sides?: number; subdiv?: number; flatten?: number; capStart?: boolean; capEnd?: boolean }): IndexedMesh {
  const sides = Math.max(3, Math.round(p.sides ?? 6));
  const raw = p.path; const m = emptyMesh();
  if (raw.length < 2) return m;
  const subdiv = Math.max(1, Math.round(p.subdiv ?? 1));
  const path = smoothPath(raw, subdiv);
  const radAt = (k: number) => {
    const f = (k / (path.length - 1)) * (p.radii.length - 1);
    const i = Math.min(p.radii.length - 2, Math.floor(f)); const t = f - i;
    if (p.radii.length === 1) return p.radii[0];
    return p.radii[i] * (1 - t) + p.radii[i + 1] * t;
  };
  const flat = p.flatten ?? 1;
  // tangents
  const T: Vec3[] = path.map((_, i) => norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])));
  // initial normal: any vector perpendicular to T0
  let N: Vec3 = Math.abs(T[0][1]) < 0.9 ? norm(cross(T[0], [0, 1, 0])) : norm(cross(T[0], [1, 0, 0]));
  const frames: [Vec3, Vec3][] = [];
  for (let i = 0; i < path.length; i++) {
    if (i > 0) { // parallel transport
      const b = cross(T[i - 1], T[i]); const bl = Math.hypot(...b);
      if (bl > 1e-8) { const axis = scale(b, 1 / bl); const ang = Math.acos(Math.max(-1, Math.min(1, dot(T[i - 1], T[i])))); N = rotateAxis(N, axis, ang); }
    }
    frames.push([N, norm(cross(T[i], N))]);
  }
  const row = sides + 1;
  for (let i = 0; i < path.length; i++) {
    const r = radAt(i); const [n, b] = frames[i];
    for (let j = 0; j <= sides; j++) {
      const a = 2 * Math.PI * j / sides;
      const off = add(scale(n, Math.cos(a) * r), scale(b, Math.sin(a) * r * flat));
      const q = add(path[i], off);
      push(m, q[0], q[1], q[2], j / sides, i / (path.length - 1));
    }
  }
  for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = i * row + j, bb = a + 1, c = a + row, d = c + 1;
    if (radAt(i) > 1e-9) m.indices.push(a, bb, c);
    if (radAt(i + 1) > 1e-9) m.indices.push(bb, d, c);
  }
  const cap = (k: number, start: boolean) => {
    const r = radAt(k); if (r <= 1e-9) return;
    const c = push(m, path[k][0], path[k][1], path[k][2], 0.5, 0.5);
    const [n, b] = frames[k]; const ring: number[] = [];
    for (let j = 0; j <= sides; j++) {
      const a = 2 * Math.PI * j / sides;
      const q = add(path[k], add(scale(n, Math.cos(a) * r), scale(b, Math.sin(a) * r * flat)));
      ring.push(push(m, q[0], q[1], q[2], 0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2));
    }
    for (let j = 0; j < sides; j++) start ? m.indices.push(c, ring[j + 1], ring[j]) : m.indices.push(c, ring[j], ring[j + 1]);
  };
  if (p.capStart !== false) cap(0, true);
  if (p.capEnd !== false) cap(path.length - 1, false);
  return m;
}

/** Ear-clipping triangulation of a simple polygon (CCW or CW accepted). */
export function triangulate(poly: Vec2[]): number[] {
  const n = poly.length; if (n < 3) return [];
  let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()]; if (area < 0) idx.reverse();
  const out: number[] = []; let guard = 0;
  const isEar = (i0: number, i1: number, i2: number, rest: number[]) => {
    const a = poly[i0], b = poly[i1], c = poly[i2];
    const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cr <= 1e-12) return false;
    for (const k of rest) {
      if (k === i0 || k === i1 || k === i2) continue;
      if (pointInTri(poly[k], a, b, c)) return false;
    }
    return true;
  };
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      if (isEar(i0, i1, i2, idx)) { out.push(i0, i1, i2); idx.splice(i, 1); clipped = true; break; }
    }
    if (!clipped) break; // degenerate polygon; stop rather than loop
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
function pointInTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2) {
  const s = (p1: Vec2, p2: Vec2, p3: Vec2) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** Extrude a 2D outline (XY plane) along Z, centred; depth may taper at the edge via `inset`. */
export function extrude(p: { outline: Vec2[]; depth: number }): IndexedMesh {
  const m = emptyMesh(); const o = p.outline; const n = o.length; if (n < 3) return m;
  const hz = p.depth / 2;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of o) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const uu = (x: number) => (x - minX) / ((maxX - minX) || 1), vv = (y: number) => (y - minY) / ((maxY - minY) || 1);
  const tris = triangulate(o); // CCW in XY => faces +z
  const front = o.map(([x, y]) => push(m, x, y, hz, uu(x), vv(y)));
  const back = o.map(([x, y]) => push(m, x, y, -hz, 1 - uu(x), vv(y)));
  for (let t = 0; t < tris.length; t += 3) {
    m.indices.push(front[tris[t]], front[tris[t + 1]], front[tris[t + 2]]);
    m.indices.push(back[tris[t]], back[tris[t + 2]], back[tris[t + 1]]);
  }
  let area = 0; for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const ccw = area > 0;
  let perim = 0; const acc: number[] = [0];
  for (let i = 0; i < n; i++) { perim += Math.hypot(o[(i + 1) % n][0] - o[i][0], o[(i + 1) % n][1] - o[i][1]); acc.push(perim); }
  for (let i = 0; i < n; i++) { // separate side quads: hard edges
    const a = o[i], b = o[(i + 1) % n];
    const u0 = acc[i] / perim, u1 = acc[i + 1] / perim;
    const q0 = push(m, a[0], a[1], hz, u0, 1), q1 = push(m, b[0], b[1], hz, u1, 1), q2 = push(m, b[0], b[1], -hz, u1, 0), q3 = push(m, a[0], a[1], -hz, u0, 0);
    if (ccw) m.indices.push(q0, q3, q2, q0, q2, q1); else m.indices.push(q0, q1, q2, q0, q2, q3);
  }
  return m;
}

/** Flat single-sided polygon facing +z (decals: eyes, brows, emblems). The engine draws
 *  triangles double sided (no GL_CULL_FACE), so a plate is visible from both sides. */
export function plate(p: { outline: Vec2[] }): IndexedMesh {
  const m = emptyMesh(); const o = p.outline; if (o.length < 3) return m;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of o) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const ids = o.map(([x, y]) => push(m, x, y, 0, (x - minX) / ((maxX - minX) || 1), (y - minY) / ((maxY - minY) || 1)));
  const t = triangulate(o);
  let area = 0; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; area += a[0] * b[1] - b[0] * a[1]; }
  for (let i = 0; i < t.length; i += 3) m.indices.push(ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]);
  void area;
  return m;
}

/** Regular / star polygon outline helper. */
export function polygon(n: number, rx: number, ry = rx, inner?: number, phase = 0): Vec2[] {
  const out: Vec2[] = []; const k = inner !== undefined ? n * 2 : n;
  for (let i = 0; i < k; i++) {
    const a = phase + Math.PI / 2 + 2 * Math.PI * i / k; const s = inner !== undefined && i % 2 ? inner : 1;
    out.push([Math.cos(a) * rx * s, Math.sin(a) * ry * s]);
  }
  return out;
}

// ---- deformers ------------------------------------------------------------
export interface Deform {
  taper?: number; // scale x/z by (1 + taper * yNorm) where yNorm in -1..1 over the bounds
  bend?: number; // bend along z: z += bend * yNorm^2 (forward lean)
  bendX?: number; // sideways bend: x += bendX * yNorm^2
  twist?: number; // degrees across the height
  flare?: number; // xz scale by (1 + flare * yNorm^2)
}

export function deform(m: IndexedMesh, d: Deform | undefined): IndexedMesh {
  if (!d) return m;
  const { taper = 0, bend = 0, bendX = 0, twist = 0, flare = 0 } = d;
  if (!taper && !bend && !bendX && !twist && !flare) return m;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < m.positions.length; i += 3) { minY = Math.min(minY, m.positions[i]); maxY = Math.max(maxY, m.positions[i]); }
  const half = (maxY - minY) / 2 || 1, mid = (maxY + minY) / 2;
  const pos = m.positions.slice();
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const t = (y - mid) / half;
    const s = Math.max(0.01, (1 + taper * t) * (1 + flare * t * t));
    x *= s; z *= s;
    if (twist) { const a = (twist * Math.PI / 180) * (t + 1) / 2; const c = Math.cos(a), sn = Math.sin(a); [x, z] = [x * c + z * sn, -x * sn + z * c]; }
    z += bend * (t + 1) * (t + 1) / 4 * half;
    x += bendX * (t + 1) * (t + 1) / 4 * half;
    pos[i] = x; pos[i + 2] = z;
  }
  return { ...m, positions: pos };
}

// ---- vector helpers -------------------------------------------------------
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
export function rotateAxis(v: Vec3, k: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}
