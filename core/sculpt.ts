// Hand-crafted stylized 3D anatomical & prop mesh sculptors.
// Every builder returns a deterministic, outward-CCW IndexedMesh with valid
// [0,1] UVs that compiles directly into Ramen Time's MeshVertex format.
import { emptyMesh, appendMesh, type IndexedMesh, type Vec2, type Vec3 } from './geom';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const pushV = (m: IndexedMesh, x: number, y: number, z: number, u: number, v: number) => {
  m.positions.push(x, y, z);
  m.uvs.push(clamp01(u), clamp01(v));
  return m.positions.length / 3 - 1;
};

/**
 * Loft a closed-ring anatomical mesh along vertical or curved cross-sections.
 * Each section has: y (or center Vec3), rx, rzFront, rzBack, zOff, cheekPinch, jawPinch.
 */
export interface LoftRing {
  y: number;
  zOff?: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  /** Pulls front-lower cheeks inward for sculpted anime jawline / bird keel. */
  frontPinch?: number;
  /** Flattens the front face plane slightly so eyes sit flush instead of floating. */
  frontFlat?: number;
}

export function loftProfile(rings: LoftRing[], seg: number, capBottom = true, capTop = true): IndexedMesh {
  const m = emptyMesh();
  const nR = rings.length;
  for (let i = 0; i < nR; i++) {
    const r = rings[i];
    const zOff = r.zOff ?? 0;
    const pinch = r.frontPinch ?? 0;
    const flat = r.frontFlat ?? 0;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2; // 0 = +Z front, pi/2 = +X right, pi = -Z back
      const sa = Math.sin(a), ca = Math.cos(a);
      const isFront = ca >= 0;
      let rx = r.rx;
      let rz = isFront ? r.rzFront : r.rzBack;
      if (isFront && pinch !== 0) {
        // Taper cheeks toward chin/keel smoothly
        const f = Math.pow(ca, 1.5);
        rx *= (1 - pinch * 0.35 * (1 - f));
        rz *= (1 + pinch * 0.12 * f);
      }
      let x = sa * rx;
      let z = ca * rz;
      if (isFront && flat > 0 && ca > 0.35) {
        // Gently plane the front eye-band so anime eyes wrap flush
        const t = (ca - 0.35) / 0.65;
        z -= flat * r.rzFront * t * t * 0.14;
      }
      pushV(m, x, r.y, z + zOff, j / seg, i / Math.max(1, nR - 1));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < nR - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      m.indices.push(a, b, d, a, d, c);
    }
  }
  if (capBottom && rings[0].rx > 1e-5) {
    const cIdx = pushV(m, 0, rings[0].y - 0.008, rings[0].zOff ?? 0, 0.5, 0);
    for (let j = 0; j < seg; j++) m.indices.push(cIdx, j + 1, j);
  }
  if (capTop && rings[nR - 1].rx > 1e-5) {
    const topBase = (nR - 1) * row;
    const cIdx = pushV(m, 0, rings[nR - 1].y + 0.008, rings[nR - 1].zOff ?? 0, 0.5, 1);
    for (let j = 0; j < seg; j++) m.indices.push(cIdx, topBase + j, topBase + j + 1);
  }
  return m;
}

/**
 * Sculpted stylized anime head: delicate pointed chin, soft cheek contour,
 * gently planed eye band (so eyes hug the face cleanly), full rounded cranium.
 * At seg=8, 5 rings -> ~144 verts (comparable to v3 blob, 5x better anatomy).
 */
export function sculptedAnimeHead(r: number, seg = 8): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -r * 0.96, zOff: r * 0.08, rx: r * 0.24, rzFront: r * 0.28, rzBack: r * 0.22, frontPinch: 0.7 }, // sculpted chin
    { y: -r * 0.58, zOff: r * 0.04, rx: r * 0.74, rzFront: r * 0.80, rzBack: r * 0.72, frontPinch: 0.45 }, // jaw / cheeks
    { y: -r * 0.08, zOff: 0.0,      rx: r * 0.97, rzFront: r * 0.94, rzBack: r * 0.94, frontFlat: 0.65 }, // eye band
    { y: r * 0.46,  zOff: -r * 0.02, rx: r * 0.93, rzFront: r * 0.88, rzBack: r * 0.92 }, // forehead / temples
    { y: r * 0.84,  zOff: -r * 0.03, rx: r * 0.48, rzFront: r * 0.45, rzBack: r * 0.48 }, // upper crown
  ];
  return loftProfile(rings, seg, true, true);
}

/**
 * Curved cylindrical/spherical patch (arc) — hugs the face or torso seamlessly!
 * Used for 3D wrap-around waist apron, curved eye/lash decals, and layered armor.
 */
export function curvedPanel(
  rx: number, rz: number, yBottom: number, yTop: number,
  arcRad: number, segX = 4, segY = 2, flareBottom = 1.08, zTilt = 0
): IndexedMesh {
  const m = emptyMesh();
  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const y = yBottom + (yTop - yBottom) * v;
    const flare = flareBottom + (1 - flareBottom) * v;
    const zShift = (1 - v) * zTilt;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const a = (u - 0.5) * arcRad; // centered on +Z
      const x = Math.sin(a) * rx * flare;
      const z = Math.cos(a) * rz * flare + zShift;
      pushV(m, x, y, z, u, v);
    }
  }
  const row = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * row + ix, b = a + 1, c = a + row, d = c + 1;
      m.indices.push(a, b, d, a, d, c);
    }
  }
  return m;
}

/**
 * Sculpted ribbon-curved anime hair lock (crescent V-ridge cross-section).
 * Looks like sculpted cel-shaded Nintendo/Genshin hair strands instead of cones!
 * 3-4 segments along path -> 18-24 engine vertices per lock.
 */
export function sculptedHairLock(path: Vec3[], widths: number[], thickness = 0.016): IndexedMesh {
  const m = emptyMesh();
  const n = path.length;
  if (n < 2) return m;
  for (let i = 0; i < n; i++) {
    const p = path[i];
    const prev = path[Math.max(0, i - 1)], next = path[Math.min(n - 1, i + 1)];
    const tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    const T: Vec3 = [tx / tl, ty / tl, tz / tl];
    // Outward normal roughly away from head center (0, p[1], 0)
    let ox = p[0], oy = 0.15, oz = p[2];
    const ol = Math.hypot(ox, oy, oz) || 1;
    ox /= ol; oy /= ol; oz /= ol;
    // Right vector = T x Out
    let rx = T[1] * oz - T[2] * oy, ry = T[2] * ox - T[0] * oz, rz = T[0] * oy - T[1] * ox;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    // Re-orthogonalize Out = R x T
    ox = ry * T[2] - rz * T[1]; oy = rz * T[0] - rx * T[2]; oz = rx * T[1] - ry * T[0];
    const w = widths[Math.min(i, widths.length - 1)];
    const th = thickness * (1 - 0.75 * (i / (n - 1)));
    const v = i / (n - 1);
    // 3 points across crescent: left edge, raised center ridge, right edge
    pushV(m, p[0] - rx * w, p[1] - ry * w, p[2] - rz * w, 0, v);
    pushV(m, p[0] + ox * th, p[1] + oy * th, p[2] + oz * th, 0.5, v);
    pushV(m, p[0] + rx * w, p[1] + ry * w, p[2] + rz * w, 1, v);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 3, b = (i + 1) * 3;
    const tip = i === n - 2 && widths[widths.length - 1] < 1e-4;
    if (tip) {
      m.indices.push(a, a + 1, b + 1, a + 1, a + 2, b + 1);
    } else {
      m.indices.push(a, a + 1, b + 1, a, b + 1, b);
      m.indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
  }
  return m;
}

/**
 * Sculpted 3D anime hand/mitten with distinct thumb & tapered palm (10 tris = 30v).
 */
export function sculptedHand(side: 1 | -1): IndexedMesh {
  const m = emptyMesh();
  const s = side;
  const pts: [number, number, number, number, number][] = [
    // wrist ring (0..3)
    [0, 0.035, 0.025, 0.5, 1],
    [0.028 * s, 0.035, 0, 1, 1],
    [0, 0.035, -0.025, 0.5, 1],
    [-0.028 * s, 0.035, 0, 0, 1],
    // knuckle / palm mid (4..7)
    [0, -0.01, 0.032, 0.5, 0.45],
    [0.034 * s, -0.01, 0.005, 1, 0.45],
    [0, -0.01, -0.028, 0.5, 0.45],
    [-0.038 * s, -0.002, 0.024, 0, 0.5], // sculpted thumb protrusion
    // fingertip taper (8)
    [0, -0.056, 0.014, 0.5, 0],
  ];
  for (const [x, y, z, u, v] of pts) pushV(m, x, y, z, u, v);
  // Note: flip winding when s < 0 so outward normals always point out
  const tri = (a: number, b: number, c: number) => s > 0 ? m.indices.push(a, b, c) : m.indices.push(a, c, b);
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    tri(i, n, n + 4); tri(i, n + 4, i + 4);
    tri(i + 4, n + 4, 8);
  }
  return m;
}

/**
 * Sculpted 3D cambered avian wing with airfoil curvature and 4 fanned flight feathers!
 * Replaces flat cardboard extrusions with true volumetric sculpted boss wings (~72v).
 */
export function sculptedBossWing(wild: boolean): IndexedMesh {
  const m = emptyMesh();
  // Leading edge (shoulder -> wrist -> wingtip) + curved cambered spine + notched feather trailing edge
  // Local space: +X is root, -X extends outward, +Y up, +Z camber outward
  const lead: Vec3[] = wild
    ? [[0.36, 0.14, 0.02], [0.0, 0.36, 0.08], [-0.45, 0.44, 0.07], [-0.98, 0.24, 0.01]]
    : [[0.36, 0.14, 0.02], [0.02, 0.34, 0.08], [-0.42, 0.40, 0.07], [-0.98, 0.20, 0.01]];
  const trail: Vec3[] = wild
    ? [[0.24, -0.14, -0.02], [-0.18, -0.22, -0.01], [-0.56, -0.38, -0.02], [-0.88, -0.14, -0.02]]
    : [[0.26, -0.14, -0.02], [-0.16, -0.28, -0.01], [-0.54, -0.34, -0.02], [-0.86, -0.16, -0.02]];
  const spine: Vec3[] = lead.map((p, i) => [
    (p[0] + trail[i][0]) * 0.5,
    (p[1] + trail[i][1]) * 0.5 + 0.05,
    0.095 * (1 - i * 0.22), // pronounced 3D airfoil camber!
  ]);
  // Push rows: lead (0..3), spine (4..7), trail (8..11)
  for (let i = 0; i < 4; i++) pushV(m, lead[i][0], lead[i][1], lead[i][2], i / 3, 1);
  for (let i = 0; i < 4; i++) pushV(m, spine[i][0], spine[i][1], spine[i][2], i / 3, 0.5);
  for (let i = 0; i < 4; i++) pushV(m, trail[i][0], trail[i][1], trail[i][2], i / 3, 0);
  // Top cambered surface (12 tris)
  for (let i = 0; i < 3; i++) {
    m.indices.push(i, i + 4, i + 5, i, i + 5, i + 1);
    m.indices.push(i + 4, i + 8, i + 9, i + 4, i + 9, i + 5);
  }
  // 3 protruding individual primary flight feather blades at the tip/trailing edge (6 tris)
  const feathers: [Vec3, Vec3, Vec3][] = wild
    ? [
        [[-0.72, 0.04, 0.02], [-0.88, -0.14, -0.02], [-1.14, 0.02, -0.04]],
        [[-0.50, -0.18, 0.01], [-0.66, -0.34, -0.02], [-0.94, -0.34, -0.04]],
        [[-0.24, -0.18, 0.01], [-0.42, -0.26, -0.02], [-0.62, -0.40, -0.04]],
      ]
    : [
        [[-0.74, 0.05, 0.02], [-0.86, -0.16, -0.02], [-1.14, 0.04, -0.03]],
        [[-0.52, -0.18, 0.01], [-0.68, -0.30, -0.02], [-0.96, -0.26, -0.03]],
        [[-0.26, -0.22, 0.01], [-0.44, -0.32, -0.02], [-0.68, -0.46, -0.03]],
      ];
  for (const [a, b, tip] of feathers) {
    const base = pushV(m, a[0], a[1], a[2], 0.2, 0.3);
    pushV(m, b[0], b[1], b[2], 0.5, 0.1);
    pushV(m, tip[0], tip[1], tip[2], 1.0, 0.0);
    m.indices.push(base, base + 1, base + 2);
  }
  return m;
}

/**
 * Sculpted 3D arched cascading rooster sickle tail plumes (5 sweeping 3D curved
 * feathers fanning out in 3D space — replaces the flat cardboard tail fan!).
 */
export function sculptedBossTail(spread: number, wild: boolean): IndexedMesh {
  let mesh = emptyMesh();
  const specs: [number, number, number, number][] = wild
    ? [[-0.40, 0.88, -0.18, 0.12], [-0.14, 1.20, -0.26, 0.13], [0.16, 1.08, -0.24, 0.13], [0.42, 0.80, -0.16, 0.11]]
    : [[-0.38, 0.90, -0.18, 0.13], [-0.13, 1.22, -0.26, 0.15], [0.13, 1.22, -0.26, 0.15], [0.38, 0.90, -0.18, 0.13]];
  for (const [xSpread, h, zArch, w] of specs) {
    const xs = xSpread * spread;
    const path: Vec3[] = [
      [xs * 0.12, 0.0, 0.04],
      [xs * 0.52, h * 0.45, zArch * 0.4],
      [xs * 0.92, h * 0.88, zArch * 1.1],
      [xs * 1.12, h * (wild ? 0.95 : 0.76), zArch * 2.0], // graceful sickle droop at tip!
    ];
    mesh = appendMesh(mesh, sculptedHairLock(path, [w * 0.85, w, w * 0.65, 0], 0.024));
  }
  return mesh;
}

/**
 * Sculpted 3D avian torso with proud forward breast keel, tapered waist,
 * and uplifted tail-base rump (replaces the plain egg blob!).
 */
export function sculptedAvianBody(bw: number, bh: number, chestPuff: number, seg = 8): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -0.60 * bh, zOff: -0.02, rx: 0.38 * bw, rzFront: 0.42, rzBack: 0.40 }, // pelvis base
    { y: -0.10 * bh, zOff: 0.05,  rx: 0.78 * bw, rzFront: 0.86 + 0.15 * chestPuff, rzBack: 0.78, frontPinch: 0.35 }, // proud puffed keel!
    { y: 0.40 * bh,  zOff: 0.11,  rx: 0.60 * bw, rzFront: 0.68 + 0.08 * chestPuff, rzBack: 0.62 }, // upper shoulders
    { y: 0.68 * bh,  zOff: 0.16,  rx: 0.30 * bw, rzFront: 0.32, rzBack: 0.32 }, // neck base
  ];
  return loftProfile(rings, seg, true, true);
}

/**
 * Volumetric 3D twisted curling supernatural flame tongue (for Blackflame Phoenix).
 * Curved crescent blade that twists in 3D space so it reads dramatically from EVERY angle!
 */
export function sculpted3DFlame(height = 0.9, width = 0.17, curl = 0.22): IndexedMesh {
  const path: Vec3[] = [
    [0, 0, 0],
    [curl * 0.42, height * 0.48, 0.075],
    [-curl * 0.22, height, -0.05],
  ];
  return sculptedHairLock(path, [width, width * 0.72, 0], 0.052);
}

// ---- High-Poly Hero Sculptors (v6 players / v9 mythic bosses) ----------------

/** Silky-smooth 7-ring sculpted anime head (seg=14..16 -> ~500v, zero faceting). */
export function sculptedAnimeHeadHigh(r: number, seg = 14): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -r * 0.96, zOff: r * 0.08,  rx: r * 0.22, rzFront: r * 0.26, rzBack: r * 0.20, frontPinch: 0.72 }, // delicate chin
    { y: -r * 0.72, zOff: r * 0.06,  rx: r * 0.56, rzFront: r * 0.62, rzBack: r * 0.54, frontPinch: 0.55 }, // lower jaw
    { y: -r * 0.38, zOff: r * 0.02,  rx: r * 0.86, rzFront: r * 0.88, rzBack: r * 0.84, frontPinch: 0.28 }, // soft cheeks
    { y: -r * 0.04, zOff: 0.0,       rx: r * 0.96, rzFront: r * 0.94, rzBack: r * 0.94, frontFlat: 0.58 }, // eye band
    { y: r * 0.32,  zOff: -r * 0.01, rx: r * 0.94, rzFront: r * 0.90, rzBack: r * 0.94 }, // forehead
    { y: r * 0.64,  zOff: -r * 0.02, rx: r * 0.76, rzFront: r * 0.72, rzBack: r * 0.76 }, // upper temples
    { y: r * 0.85,  zOff: -r * 0.03, rx: r * 0.44, rzFront: r * 0.42, rzBack: r * 0.45 }, // tucked crown
  ];
  return loftProfile(rings, seg, true, true);
}

/** High-res contoured designer streetwear sneaker upper (8-sided smooth lofted shell). */
export function sculptedSneakerHigh(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.020, zOff: 0.018, rx: 0.064, rzFront: 0.114, rzBack: 0.112 },
    { y: 0.042, zOff: 0.012, rx: 0.060, rzFront: 0.104, rzBack: 0.102, frontPinch: 0.22 },
    { y: 0.066, zOff: -0.014, rx: 0.052, rzFront: 0.072, rzBack: 0.082, frontPinch: 0.25 },
    { y: 0.092, zOff: -0.026, rx: 0.044, rzFront: 0.048, rzBack: 0.062 },
  ];
  return loftProfile(rings, 10, false, true);
}

/** High-res sculpted thick rubber streetwear midsole/outsole (10-sided smooth contour). */
export function sculptedSneakerSoleHigh(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.000, zOff: 0.020, rx: 0.068, rzFront: 0.120, rzBack: 0.116 },
    { y: 0.012, zOff: 0.020, rx: 0.070, rzFront: 0.122, rzBack: 0.118 },
    { y: 0.024, zOff: 0.018, rx: 0.066, rzFront: 0.116, rzBack: 0.114 },
  ];
  return loftProfile(rings, 10, true, false);
}

/** Silky-smooth 6-ring sculpted avian torso with prominent forward breast keel. */
export function sculptedAvianBodyHigh(bw: number, bh: number, chestPuff: number, seg = 14): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -0.62 * bh, zOff: -0.02, rx: 0.34 * bw, rzFront: 0.38, rzBack: 0.36 },
    { y: -0.36 * bh, zOff: 0.02,  rx: 0.68 * bw, rzFront: 0.76 + 0.08 * chestPuff, rzBack: 0.70 },
    { y: -0.04 * bh, zOff: 0.06,  rx: 0.80 * bw, rzFront: 0.88 + 0.16 * chestPuff, rzBack: 0.78, frontPinch: 0.32 },
    { y: 0.26 * bh,  zOff: 0.10,  rx: 0.72 * bw, rzFront: 0.80 + 0.12 * chestPuff, rzBack: 0.72, frontPinch: 0.24 },
    { y: 0.50 * bh,  zOff: 0.13,  rx: 0.50 * bw, rzFront: 0.56 + 0.06 * chestPuff, rzBack: 0.52 },
    { y: 0.70 * bh,  zOff: 0.16,  rx: 0.28 * bw, rzFront: 0.30, rzBack: 0.30 },
  ];
  return loftProfile(rings, seg, true, true);
}

/** High-res 3D cambered airfoil boss wing with 6 curved primary flight-feather blades. */
export function sculptedBossWingHigh(wild: boolean): IndexedMesh {
  const m = emptyMesh();
  const lead: Vec3[] = wild
    ? [[0.36, 0.14, 0.02], [0.10, 0.30, 0.08], [-0.18, 0.42, 0.09], [-0.48, 0.44, 0.07], [-0.76, 0.36, 0.04], [-1.02, 0.22, 0.00]]
    : [[0.36, 0.14, 0.02], [0.12, 0.28, 0.08], [-0.16, 0.38, 0.09], [-0.46, 0.40, 0.07], [-0.74, 0.34, 0.04], [-1.02, 0.20, 0.00]];
  const trail: Vec3[] = wild
    ? [[0.24, -0.14, -0.02], [-0.02, -0.20, -0.01], [-0.26, -0.28, -0.02], [-0.52, -0.34, -0.02], [-0.76, -0.24, -0.02], [-0.92, -0.10, -0.02]]
    : [[0.26, -0.14, -0.02], [0.00, -0.22, -0.01], [-0.26, -0.30, -0.02], [-0.54, -0.32, -0.02], [-0.76, -0.24, -0.02], [-0.90, -0.12, -0.02]];
  const spine: Vec3[] = lead.map((p, i) => [
    (p[0] + trail[i][0]) * 0.5,
    (p[1] + trail[i][1]) * 0.5 + 0.055,
    0.11 * (1 - i * 0.14),
  ]);
  const n = lead.length;
  for (let i = 0; i < n; i++) pushV(m, lead[i][0], lead[i][1], lead[i][2], i / (n - 1), 1);
  for (let i = 0; i < n; i++) pushV(m, spine[i][0], spine[i][1], spine[i][2], i / (n - 1), 0.5);
  for (let i = 0; i < n; i++) pushV(m, trail[i][0], trail[i][1], trail[i][2], i / (n - 1), 0);
  for (let i = 0; i < n - 1; i++) {
    m.indices.push(i, i + n, i + n + 1, i, i + n + 1, i + 1);
    m.indices.push(i + n, i + 2 * n, i + 2 * n + 1, i + n, i + 2 * n + 1, i + n + 1);
  }
  // 5 protruding sculpted primary flight-feather blades fanning from the wingtip & trailing edge
  const blades: [Vec3, Vec3, Vec3][] = [
    [[-0.86, 0.12, 0.02], [-0.96, -0.06, -0.02], [-1.22, 0.12, -0.03]],
    [[-0.76, -0.02, 0.01], [-0.88, -0.18, -0.02], [-1.14, -0.08, -0.03]],
    [[-0.60, -0.14, 0.01], [-0.74, -0.28, -0.02], [-1.00, -0.26, -0.03]],
    [[-0.42, -0.20, 0.01], [-0.56, -0.32, -0.02], [-0.80, -0.38, -0.03]],
    [[-0.22, -0.20, 0.01], [-0.36, -0.30, -0.02], [-0.56, -0.38, -0.03]],
  ];
  for (const [a, b, tip] of blades) {
    const base = pushV(m, a[0], a[1], a[2], 0.2, 0.3);
    pushV(m, b[0], b[1], b[2], 0.5, 0.1);
    pushV(m, tip[0], tip[1], tip[2], 1.0, 0.0);
    m.indices.push(base, base + 1, base + 2);
  }
  return m;
}

/** High-res 7-plume cascading 3D arched rooster sickle tail. */
export function sculptedBossTailHigh(spread: number, wild: boolean): IndexedMesh {
  let mesh = emptyMesh();
  const specs: [number, number, number, number][] = wild
    ? [[-0.48, 0.80, -0.16, 0.10], [-0.32, 1.06, -0.22, 0.11], [-0.14, 1.24, -0.28, 0.12], [0.02, 0.96, -0.22, 0.11], [0.18, 1.18, -0.28, 0.12], [0.34, 0.98, -0.20, 0.11], [0.48, 0.74, -0.15, 0.10]]
    : [[-0.46, 0.82, -0.16, 0.10], [-0.30, 1.06, -0.22, 0.12], [-0.14, 1.22, -0.27, 0.13], [0.00, 1.30, -0.30, 0.14], [0.14, 1.22, -0.27, 0.13], [0.30, 1.06, -0.22, 0.12], [0.46, 0.82, -0.16, 0.10]];
  for (const [xSpread, h, zArch, w] of specs) {
    const xs = xSpread * spread;
    const path: Vec3[] = [
      [xs * 0.10, 0.0, 0.04],
      [xs * 0.42, h * 0.36, zArch * 0.3],
      [xs * 0.78, h * 0.76, zArch * 0.85],
      [xs * 1.05, h * 0.96, zArch * 1.5],
      [xs * 1.18, h * (wild ? 0.92 : 0.72), zArch * 2.25],
    ];
    mesh = appendMesh(mesh, sculptedHairLock(path, [w * 0.85, w, w * 0.82, w * 0.48, 0], 0.026));
  }
  return mesh;
}

/** High-res 4-segment volumetric twisted curling supernatural black flame tongue. */
export function sculpted3DFlameHigh(height = 0.94, width = 0.18, curl = 0.25): IndexedMesh {
  const path: Vec3[] = [
    [0, 0, 0],
    [curl * 0.38, height * 0.28, 0.07],
    [-curl * 0.32, height * 0.62, -0.06],
    [curl * 0.24, height * 0.86, 0.05],
    [-curl * 0.10, height, -0.02],
  ];
  return sculptedHairLock(path, [width, width * 0.88, width * 0.62, width * 0.30, 0], 0.052);
}

// ---- Ultra-Fidelity Hero Sculptors (v8 players / v11 mythic bosses) ----------

/** Ultra-smooth 9-ring, 20-sided sculpted anime head (console-grade silhouette). */
export function sculptedAnimeHeadUltra(r: number, seg = 20): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -r * 0.97, zOff: r * 0.08,  rx: r * 0.18, rzFront: r * 0.22, rzBack: r * 0.18, frontPinch: 0.75 }, // delicate chin tip
    { y: -r * 0.80, zOff: r * 0.07,  rx: r * 0.44, rzFront: r * 0.50, rzBack: r * 0.42, frontPinch: 0.62 }, // lower jaw
    { y: -r * 0.56, zOff: r * 0.04,  rx: r * 0.74, rzFront: r * 0.78, rzBack: r * 0.72, frontPinch: 0.40 }, // jaw curve
    { y: -r * 0.28, zOff: r * 0.01,  rx: r * 0.92, rzFront: r * 0.92, rzBack: r * 0.90, frontPinch: 0.18 }, // full soft cheeks
    { y: -r * 0.02, zOff: 0.0,       rx: r * 0.96, rzFront: r * 0.94, rzBack: r * 0.94, frontFlat: 0.55 }, // eye band
    { y: r * 0.24,  zOff: -r * 0.01, rx: r * 0.95, rzFront: r * 0.92, rzBack: r * 0.95 }, // lower forehead
    { y: r * 0.50,  zOff: -r * 0.02, rx: r * 0.86, rzFront: r * 0.82, rzBack: r * 0.86 }, // upper forehead
    { y: r * 0.72,  zOff: -r * 0.025, rx: r * 0.66, rzFront: r * 0.62, rzBack: r * 0.66 }, // temples
    { y: r * 0.86,  zOff: -r * 0.03, rx: r * 0.42, rzFront: r * 0.40, rzBack: r * 0.43 }, // tucked crown
  ];
  return loftProfile(rings, seg, true, true);
}

/** Ultra-smooth 14-sided contoured designer sneaker upper with rounded toe cap & ankle collar. */
export function sculptedSneakerUltra(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.020, zOff: 0.018, rx: 0.064, rzFront: 0.116, rzBack: 0.112 },
    { y: 0.036, zOff: 0.015, rx: 0.062, rzFront: 0.112, rzBack: 0.106, frontPinch: 0.15 },
    { y: 0.052, zOff: 0.004, rx: 0.057, rzFront: 0.094, rzBack: 0.096, frontPinch: 0.22 },
    { y: 0.072, zOff: -0.016, rx: 0.050, rzFront: 0.068, rzBack: 0.080, frontPinch: 0.24 },
    { y: 0.094, zOff: -0.026, rx: 0.044, rzFront: 0.048, rzBack: 0.062 },
  ];
  return loftProfile(rings, 14, false, true);
}

/** Ultra-smooth 14-sided sculpted thick rubber streetwear midsole/outsole. */
export function sculptedSneakerSoleUltra(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.000, zOff: 0.020, rx: 0.068, rzFront: 0.122, rzBack: 0.116 },
    { y: 0.012, zOff: 0.020, rx: 0.071, rzFront: 0.124, rzBack: 0.118 },
    { y: 0.024, zOff: 0.018, rx: 0.066, rzFront: 0.117, rzBack: 0.114 },
  ];
  return loftProfile(rings, 14, true, false);
}

/** Ultra-smooth 8-ring, 20-sided sculpted avian torso with prominent forward breast keel. */
export function sculptedAvianBodyUltra(bw: number, bh: number, chestPuff: number, seg = 20): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -0.62 * bh, zOff: -0.02, rx: 0.32 * bw, rzFront: 0.36, rzBack: 0.34 },
    { y: -0.44 * bh, zOff: 0.00,  rx: 0.58 * bw, rzFront: 0.66 + 0.06 * chestPuff, rzBack: 0.62 },
    { y: -0.22 * bh, zOff: 0.03,  rx: 0.76 * bw, rzFront: 0.84 + 0.12 * chestPuff, rzBack: 0.75, frontPinch: 0.22 },
    { y: 0.02 * bh,  zOff: 0.07,  rx: 0.81 * bw, rzFront: 0.90 + 0.18 * chestPuff, rzBack: 0.79, frontPinch: 0.34 },
    { y: 0.24 * bh,  zOff: 0.10,  rx: 0.74 * bw, rzFront: 0.82 + 0.14 * chestPuff, rzBack: 0.74, frontPinch: 0.28 },
    { y: 0.42 * bh,  zOff: 0.12,  rx: 0.58 * bw, rzFront: 0.66 + 0.08 * chestPuff, rzBack: 0.60 },
    { y: 0.58 * bh,  zOff: 0.14,  rx: 0.42 * bw, rzFront: 0.46, rzBack: 0.44 },
    { y: 0.70 * bh,  zOff: 0.16,  rx: 0.28 * bw, rzFront: 0.30, rzBack: 0.30 },
  ];
  return loftProfile(rings, seg, true, true);
}

/** Ultra-res 8-span cambered airfoil boss wing with 7 sculpted primary flight-feather blades. */
export function sculptedBossWingUltra(wild: boolean): IndexedMesh {
  const m = emptyMesh();
  const lead: Vec3[] = wild
    ? [[0.36, 0.14, 0.02], [0.16, 0.27, 0.07], [-0.04, 0.38, 0.09], [-0.26, 0.44, 0.09], [-0.50, 0.44, 0.07], [-0.74, 0.38, 0.04], [-0.94, 0.28, 0.02], [-1.06, 0.18, 0.00]]
    : [[0.36, 0.14, 0.02], [0.18, 0.26, 0.07], [-0.02, 0.35, 0.09], [-0.24, 0.40, 0.09], [-0.48, 0.40, 0.07], [-0.72, 0.35, 0.04], [-0.92, 0.26, 0.02], [-1.06, 0.16, 0.00]];
  const trail: Vec3[] = wild
    ? [[0.24, -0.14, -0.02], [0.06, -0.18, -0.01], [-0.14, -0.25, -0.02], [-0.34, -0.32, -0.02], [-0.54, -0.34, -0.02], [-0.74, -0.26, -0.02], [-0.88, -0.16, -0.02], [-0.96, -0.06, -0.02]]
    : [[0.26, -0.14, -0.02], [0.08, -0.20, -0.01], [-0.12, -0.26, -0.02], [-0.34, -0.32, -0.02], [-0.56, -0.32, -0.02], [-0.74, -0.26, -0.02], [-0.88, -0.16, -0.02], [-0.96, -0.08, -0.02]];
  const spine: Vec3[] = lead.map((p, i) => [
    (p[0] + trail[i][0]) * 0.5,
    (p[1] + trail[i][1]) * 0.5 + 0.06,
    0.12 * (1 - i * 0.11),
  ]);
  const n = lead.length;
  for (let i = 0; i < n; i++) pushV(m, lead[i][0], lead[i][1], lead[i][2], i / (n - 1), 1);
  for (let i = 0; i < n; i++) pushV(m, spine[i][0], spine[i][1], spine[i][2], i / (n - 1), 0.5);
  for (let i = 0; i < n; i++) pushV(m, trail[i][0], trail[i][1], trail[i][2], i / (n - 1), 0);
  for (let i = 0; i < n - 1; i++) {
    m.indices.push(i, i + n, i + n + 1, i, i + n + 1, i + 1);
    m.indices.push(i + n, i + 2 * n, i + 2 * n + 1, i + n, i + 2 * n + 1, i + n + 1);
  }
  const blades: [Vec3, Vec3, Vec3][] = [
    [[-0.90, 0.14, 0.02], [-0.98, -0.02, -0.02], [-1.26, 0.14, -0.03]],
    [[-0.82, 0.02, 0.01], [-0.92, -0.14, -0.02], [-1.20, -0.04, -0.03]],
    [[-0.70, -0.10, 0.01], [-0.82, -0.24, -0.02], [-1.08, -0.20, -0.03]],
    [[-0.56, -0.18, 0.01], [-0.70, -0.30, -0.02], [-0.94, -0.34, -0.03]],
    [[-0.40, -0.22, 0.01], [-0.54, -0.32, -0.02], [-0.76, -0.40, -0.03]],
    [[-0.24, -0.20, 0.01], [-0.38, -0.30, -0.02], [-0.56, -0.38, -0.03]],
    [[-0.08, -0.18, 0.01], [-0.22, -0.26, -0.02], [-0.36, -0.34, -0.03]],
  ];
  for (const [a, b, tip] of blades) {
    const base = pushV(m, a[0], a[1], a[2], 0.2, 0.3);
    pushV(m, b[0], b[1], b[2], 0.5, 0.1);
    pushV(m, tip[0], tip[1], tip[2], 1.0, 0.0);
    m.indices.push(base, base + 1, base + 2);
  }
  return m;
}

/** Ultra-res 9-plume cascading 3D arched rooster sickle tail. */
export function sculptedBossTailUltra(spread: number, wild: boolean): IndexedMesh {
  let mesh = emptyMesh();
  const specs: [number, number, number, number][] = wild
    ? [[-0.50, 0.76, -0.15, 0.09], [-0.38, 0.98, -0.20, 0.10], [-0.24, 1.18, -0.25, 0.11], [-0.10, 1.28, -0.28, 0.12], [0.02, 0.96, -0.22, 0.11], [0.14, 1.22, -0.28, 0.12], [0.28, 1.08, -0.24, 0.11], [0.40, 0.90, -0.18, 0.10], [0.50, 0.72, -0.14, 0.09]]
    : [[-0.48, 0.78, -0.15, 0.10], [-0.36, 0.98, -0.20, 0.11], [-0.24, 1.14, -0.25, 0.12], [-0.12, 1.26, -0.28, 0.13], [0.00, 1.32, -0.31, 0.14], [0.12, 1.26, -0.28, 0.13], [0.24, 1.14, -0.25, 0.12], [0.36, 0.98, -0.20, 0.11], [0.48, 0.78, -0.15, 0.10]];
  for (const [xSpread, h, zArch, w] of specs) {
    const xs = xSpread * spread;
    const path: Vec3[] = [
      [xs * 0.08, 0.0, 0.04],
      [xs * 0.36, h * 0.30, zArch * 0.25],
      [xs * 0.68, h * 0.66, zArch * 0.70],
      [xs * 0.96, h * 0.92, zArch * 1.35],
      [xs * 1.14, h * 0.94, zArch * 1.95],
      [xs * 1.22, h * (wild ? 0.88 : 0.68), zArch * 2.50],
    ];
    mesh = appendMesh(mesh, sculptedHairLock(path, [w * 0.85, w, w * 0.92, w * 0.68, w * 0.36, 0], 0.028));
  }
  return mesh;
}

// ---- Console-Grade Hero Sculptors (v9 players / v12 mythic bosses) -----------

/** Mirror-smooth 11-ring, 28-sided sculpted anime head (console-grade silhouette). */
export function sculptedAnimeHeadConsole(r: number, seg = 28): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -r * 0.97, zOff: r * 0.08,  rx: r * 0.16, rzFront: r * 0.20, rzBack: r * 0.16, frontPinch: 0.78 },
    { y: -r * 0.84, zOff: r * 0.075, rx: r * 0.38, rzFront: r * 0.44, rzBack: r * 0.36, frontPinch: 0.66 },
    { y: -r * 0.66, zOff: r * 0.055, rx: r * 0.64, rzFront: r * 0.69, rzBack: r * 0.62, frontPinch: 0.48 },
    { y: -r * 0.44, zOff: r * 0.03,  rx: r * 0.84, rzFront: r * 0.86, rzBack: r * 0.82, frontPinch: 0.28 },
    { y: -r * 0.22, zOff: r * 0.01,  rx: r * 0.94, rzFront: r * 0.93, rzBack: r * 0.92, frontPinch: 0.12 },
    { y: -r * 0.02, zOff: 0.0,       rx: r * 0.96, rzFront: r * 0.94, rzBack: r * 0.94, frontFlat: 0.52 },
    { y: r * 0.18,  zOff: -r * 0.005, rx: r * 0.96, rzFront: r * 0.93, rzBack: r * 0.95 },
    { y: r * 0.38,  zOff: -r * 0.015, rx: r * 0.92, rzFront: r * 0.88, rzBack: r * 0.92 },
    { y: r * 0.58,  zOff: -r * 0.02, rx: r * 0.80, rzFront: r * 0.76, rzBack: r * 0.80 },
    { y: r * 0.74,  zOff: -r * 0.025, rx: r * 0.62, rzFront: r * 0.58, rzBack: r * 0.62 },
    { y: r * 0.86,  zOff: -r * 0.03, rx: r * 0.40, rzFront: r * 0.38, rzBack: r * 0.41 },
  ];
  return loftProfile(rings, seg, true, true);
}

/** Mirror-smooth 20-sided contoured streetwear sneaker upper with rounded toe cap. */
export function sculptedSneakerConsole(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.020, zOff: 0.018, rx: 0.064, rzFront: 0.118, rzBack: 0.112 },
    { y: 0.032, zOff: 0.016, rx: 0.063, rzFront: 0.116, rzBack: 0.109, frontPinch: 0.12 },
    { y: 0.046, zOff: 0.010, rx: 0.060, rzFront: 0.106, rzBack: 0.102, frontPinch: 0.18 },
    { y: 0.060, zOff: -0.004, rx: 0.055, rzFront: 0.086, rzBack: 0.092, frontPinch: 0.22 },
    { y: 0.076, zOff: -0.018, rx: 0.049, rzFront: 0.064, rzBack: 0.078, frontPinch: 0.24 },
    { y: 0.094, zOff: -0.026, rx: 0.044, rzFront: 0.048, rzBack: 0.062 },
  ];
  return loftProfile(rings, 20, false, true);
}

/** Mirror-smooth 20-sided thick sculpted rubber streetwear midsole/outsole. */
export function sculptedSneakerSoleConsole(): IndexedMesh {
  const rings: LoftRing[] = [
    { y: 0.000, zOff: 0.020, rx: 0.068, rzFront: 0.123, rzBack: 0.117 },
    { y: 0.008, zOff: 0.020, rx: 0.071, rzFront: 0.125, rzBack: 0.119 },
    { y: 0.016, zOff: 0.020, rx: 0.070, rzFront: 0.123, rzBack: 0.118 },
    { y: 0.024, zOff: 0.018, rx: 0.066, rzFront: 0.118, rzBack: 0.114 },
  ];
  return loftProfile(rings, 20, true, false);
}

/** Mirror-smooth 10-ring, 28-sided sculpted avian body with proud forward keel. */
export function sculptedAvianBodyConsole(bw: number, bh: number, chestPuff: number, seg = 28): IndexedMesh {
  const rings: LoftRing[] = [
    { y: -0.62 * bh, zOff: -0.02, rx: 0.30 * bw, rzFront: 0.34, rzBack: 0.32 },
    { y: -0.48 * bh, zOff: -0.01, rx: 0.52 * bw, rzFront: 0.60 + 0.05 * chestPuff, rzBack: 0.56 },
    { y: -0.32 * bh, zOff: 0.01,  rx: 0.70 * bw, rzFront: 0.78 + 0.10 * chestPuff, rzBack: 0.70, frontPinch: 0.16 },
    { y: -0.14 * bh, zOff: 0.04,  rx: 0.79 * bw, rzFront: 0.88 + 0.15 * chestPuff, rzBack: 0.77, frontPinch: 0.28 },
    { y: 0.04 * bh,  zOff: 0.07,  rx: 0.81 * bw, rzFront: 0.91 + 0.18 * chestPuff, rzBack: 0.79, frontPinch: 0.35 },
    { y: 0.20 * bh,  zOff: 0.095, rx: 0.76 * bw, rzFront: 0.85 + 0.15 * chestPuff, rzBack: 0.75, frontPinch: 0.30 },
    { y: 0.35 * bh,  zOff: 0.115, rx: 0.66 * bw, rzFront: 0.74 + 0.10 * chestPuff, rzBack: 0.66, frontPinch: 0.20 },
    { y: 0.48 * bh,  zOff: 0.13,  rx: 0.52 * bw, rzFront: 0.58 + 0.06 * chestPuff, rzBack: 0.54 },
    { y: 0.60 * bh,  zOff: 0.145, rx: 0.39 * bw, rzFront: 0.43, rzBack: 0.41 },
    { y: 0.70 * bh,  zOff: 0.16,  rx: 0.28 * bw, rzFront: 0.30, rzBack: 0.30 },
  ];
  return loftProfile(rings, seg, true, true);
}

/** Console-grade 10-span cambered airfoil boss wing with 9 primary flight feathers. */
export function sculptedBossWingConsole(wild: boolean): IndexedMesh {
  const m = emptyMesh();
  const n = 10;
  const lead: Vec3[] = [];
  const trail: Vec3[] = [];
  const spine: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = 0.36 - t * 1.44;
    const ly = 0.14 + Math.sin(t * Math.PI * 0.82) * (wild ? 0.32 : 0.28) - t * 0.04;
    const lz = 0.02 + Math.sin(t * Math.PI) * 0.08;
    const ty = -0.14 - Math.sin(t * Math.PI * 0.9) * (wild ? 0.20 : 0.18) + t * 0.08;
    const tz = -0.02;
    lead.push([x, ly, lz]);
    trail.push([x + 0.08 * (1 - t), ty, tz]);
    spine.push([x + 0.04 * (1 - t), (ly + ty) * 0.5 + 0.065, 0.13 * (1 - t * 0.72)]);
  }
  for (let i = 0; i < n; i++) pushV(m, lead[i][0], lead[i][1], lead[i][2], i / (n - 1), 1);
  for (let i = 0; i < n; i++) pushV(m, spine[i][0], spine[i][1], spine[i][2], i / (n - 1), 0.5);
  for (let i = 0; i < n; i++) pushV(m, trail[i][0], trail[i][1], trail[i][2], i / (n - 1), 0);
  for (let i = 0; i < n - 1; i++) {
    m.indices.push(i, i + n, i + n + 1, i, i + n + 1, i + 1);
    m.indices.push(i + n, i + 2 * n, i + 2 * n + 1, i + n, i + 2 * n + 1, i + n + 1);
  }
  // 9 curved sculpted primary flight-feather blades fanning across the span
  for (let k = 0; k < 9; k++) {
    const f = k / 8;
    const x0 = -0.94 + f * 0.92;
    const y0 = 0.10 - f * 0.26 - Math.sin(f * Math.PI) * 0.10;
    const tx = x0 - 0.34 * (1 - f * 0.45);
    const ty = y0 + (0.06 - f * 0.24);
    const base = pushV(m, x0, y0 + 0.04, 0.02, 0.2, 0.3);
    pushV(m, x0 - 0.10, y0 - 0.09, -0.02, 0.5, 0.1);
    pushV(m, tx, ty, -0.035, 1.0, 0.0);
    m.indices.push(base, base + 1, base + 2);
  }
  return m;
}

/** Console-grade 11-plume 6-segment cascading 3D arched rooster sickle tail. */
export function sculptedBossTailConsole(spread: number, wild: boolean): IndexedMesh {
  let mesh = emptyMesh();
  const count = 11;
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * 2 - 1; // -1..1
    const absU = Math.abs(u);
    const xs = u * 0.52 * spread;
    const h = (1.34 - absU * absU * 0.58) * (wild && i % 2 === 1 ? 0.82 : 1.0);
    const zArch = -0.32 + absU * 0.16;
    const w = 0.135 - absU * 0.04;
    const path: Vec3[] = [
      [xs * 0.06, 0.0, 0.04],
      [xs * 0.30, h * 0.26, zArch * 0.22],
      [xs * 0.58, h * 0.58, zArch * 0.62],
      [xs * 0.86, h * 0.86, zArch * 1.18],
      [xs * 1.06, h * 0.96, zArch * 1.78],
      [xs * 1.18, h * 0.88, zArch * 2.35],
      [xs * 1.24, h * (wild ? 0.84 : 0.64), zArch * 2.85],
    ];
    mesh = appendMesh(mesh, sculptedHairLock(path, [w * 0.85, w, w * 0.95, w * 0.78, w * 0.52, w * 0.24, 0], 0.03));
  }
  return mesh;
}
