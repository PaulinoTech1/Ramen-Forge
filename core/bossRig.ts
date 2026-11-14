import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { PartDoc, Vec3 } from './doc';
import { REST_BOSS_POSE, type Pose } from './anim';
const rad = Math.PI / 180;
const face = /^(head|crest|beak_|wattle|eye|iris|shine|brow|maw|halo)/;
function rotate(p: PartDoc, pivot: Vec3, angles: Vec3) {
  if (angles.every(x => x === 0)) return;
  const m = new Matrix4().compose(new Vector3(...p.transform.t), new Quaternion().setFromEuler(new Euler(...p.transform.r.map(x => x * rad) as [number, number, number])), new Vector3(...p.transform.s));
  const r = new Matrix4().makeTranslation(...pivot).multiply(new Matrix4().makeRotationFromEuler(new Euler(angles[0] * rad, angles[1] * rad, angles[2] * rad))).multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
  m.premultiply(r);
  const t = new Vector3(), q = new Quaternion(), s = new Vector3(); m.decompose(t, q, s);
  const e = new Euler().setFromQuaternion(q);
  p.transform = { t: t.toArray() as Vec3, r: [e.x / rad, e.y / rad, e.z / rad], s: s.toArray() as Vec3 };
}
/** Explicit mirrored limbs allow independent left/right attack motion.
 * The primary ids are retained. v1-v3 keep their frozen builder and contracts. */
export function poseBoss(parts: PartDoc[], pose: Pose | undefined, bodyY: number, headY: number, headZ: number, version = 5): PartDoc[] {
  const out: PartDoc[] = [];
  for (const p of parts) {
    if (!p.mirror) { out.push(p); continue; }
    const [x, y, z] = p.transform.t, [rx, ry, rz] = p.transform.r, [sx, sy, sz] = p.transform.s;
    out.push({ ...p, mirror: false }, { ...p, id: p.id + '_mirror', name: p.name + ' (opposite)', mirror: false,
      transform: { t: [-x, y, z], r: [rx, -ry, -rz], s: [-sx, sy, sz] } });
  }
  if (!pose) return out;
  const b = { ...REST_BOSS_POSE, ...pose.boss };
  for (const p of out) {
    if (p.role === 'wing') {
      const side = p.transform.t[0] < 0 ? -1 : 1;
      rotate(p, p.transform.t, [0, side * -b.reach * 60, side * -(side > 0 ? b.wingL : b.wingR)]);
    }
    if (p.role === 'tail') rotate(p, [0, bodyY + 0.17, -0.7], [b.tail, 0, 0]);
    if (p.id.startsWith('beak_lower')) rotate(p, p.transform.t, [b.jaw * 40, 0, 0]);
    if (face.test(p.id)) rotate(p, [0, headY, headZ], [pose.headPitch, 0, b.headRoll]);
    if (p.role === 'flame') {
      const side = p.transform.t[0] < 0 ? -1 : 1;
      if (version < 5) {
        // Preserve the original v4 attack geometry when reviewing earlier revisions.
        p.deform = { ...p.deform, bendX: side * b.flame * 0.3, bend: b.flame * 0.13, twist: side * b.flame * 18 };
        p.transform.s = [p.transform.s[0], p.transform.s[1] * (1 + b.flame * 0.25), p.transform.s[2]];
      } else {
        const index = Number(p.id.match(/^black_flame_(\d+)/)?.[1] ?? 0);
        const phase = index * 1.13 + b.flame * Math.PI * 2;
        p.deform = { ...p.deform,
          bendX: side * b.flame * (0.65 + 0.25 * Math.sin(phase)),
          bend: b.flame * (0.22 + 0.18 * Math.cos(phase)),
          twist: side * b.flame * (38 + 15 * Math.sin(phase + 0.8)) };
        p.transform.s = [p.transform.s[0], p.transform.s[1] * (1 + b.flame * (0.55 + 0.2 * Math.cos(phase))), p.transform.s[2]];
      }
    }
    if (p.role !== 'leg' && p.role !== 'foot') {
      rotate(p, [0, bodyY, 0], [pose.lean, 0, 0]);
      p.transform.t = p.transform.t.map((x, i) => x + pose.root[i]) as Vec3;
    }
  }
  return out;
}
