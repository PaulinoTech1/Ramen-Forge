// Frozen v2 anime player geometry builder. Preserves bit-identical hashes for
// historical revisions (v1/v2) and legacy anime_june migrations.
import type { Vec2, Vec3 } from '../geom';
import { polygon } from '../geom';
import type { PartDoc } from '../doc';
import { P, T } from './types';
import type { Pose } from '../anim';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const vadd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vscale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function ik2(root: Vec3, target: Vec3, a: number, b: number, pole: Vec3): { joint: Vec3; end: Vec3 } {
  let d = vsub(target, root); let len = Math.hypot(d[0], d[1], d[2]);
  const maxLen = (a + b) * 0.999, minLen = Math.abs(a - b) + 1e-4;
  if (len < 1e-6) { d = [0, -1, 0]; len = minLen; }
  const u = vscale(d, 1 / len); const L = Math.min(maxLen, Math.max(minLen, len));
  const end = vadd(root, vscale(u, L));
  const along = (a * a - b * b + L * L) / (2 * L); const h = Math.sqrt(Math.max(0, a * a - along * along));
  let w = vsub(pole, vscale(u, vdot(pole, u))); if (Math.hypot(w[0], w[1], w[2]) < 1e-6) w = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; w = vnorm(w);
  return { joint: vadd(vadd(root, vscale(u, along)), vscale(w, h)), end };
}
function pitchPart(part: PartDoc, pivot: Vec3, deg: number) {
  if (!deg) return;
  const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
  const t = vsub(part.transform.t, pivot);
  part.transform = { ...part.transform, t: [pivot[0] + t[0], pivot[1] + t[1] * c - t[2] * sn, pivot[2] + t[1] * sn + t[2] * c], r: [part.transform.r[0] + deg, part.transform.r[1], part.transform.r[2]] };
}
const pitchPoint = (q: Vec3, pivot: Vec3, deg: number): Vec3 => { const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); const t = vsub(q, pivot); return [pivot[0] + t[0], pivot[1] + t[1] * c - t[2] * sn, pivot[2] + t[1] * sn + t[2] * c]; };
const HEAD_IDS = /^(head|eye|iris|pupil|shine|lash|brow|mouth|blush|hair|hair_back|bang_|side_|spike_|ponytail|headband|cap_brim|ribbon_)/;
const POSED_WORLD_IDS = /^(leg_|shoe_|arm_|spoon|notebook|egg)/;

export function buildPlayerV2(p: Record<string, any>): PartDoc[] {
  const d = p.detail ?? 1; const res = (n: number) => Math.max(3, Math.round(n * d));
  const hs = p.headSize, b = p.build, sw = p.shoulderWidth, ll = p.legLength, e = p.energy;
  const hairStyle = Math.round(p.hairStyle ?? 0), headwear = Math.round(p.headwear ?? 1), item = Math.round(p.heldItem ?? 1);
  const hipY = 0.6 * ll, kneeY = 0.32 * ll, ankleY = 0.08;
  const waistY = hipY + 0.17, chestY = hipY + 0.33, shoulderY = hipY + 0.39, neckTop = shoulderY + 0.1;
  const headR = 0.205 * hs, headY = neckTop + headR * 0.82, headZ = 0.01;
  const front = headZ + headR * 0.93;
  const shX = 0.165 * sw * lerp(1.08, 0.94, b);
  const parts: PartDoc[] = [];
  const add = (x: PartDoc) => parts.push(x);
  const pose: Pose | undefined = p.__pose;
  const root: Vec3 = pose ? pose.root : [0, 0, 0];
  const leanPivot: Vec3 = [0, hipY, 0];
  const bodyToWorld = (q: Vec3): Vec3 => vadd(pose ? pitchPoint(q, leanPivot, pose.lean) : q, root);
  const st = p.stride;
  for (const [side, id] of [[-1, 'leg_l'], [1, 'leg_r']] as const) {
    const fwd = side < 0 ? 0.06 * st : -0.04 * st;
    const hx = side * lerp(0.085, 0.095, b);
    let legPath: Vec3[] = [[hx * 0.85, hipY - 0.035, 0], [hx * 1.08 + side * 0.01 * st, kneeY, 0.03 + fwd], [hx * 1.1 + side * 0.02 * st, ankleY - 0.01, fwd]];
    let shoeAt: Vec3 = [hx * 1.1 + side * 0.02 * st, 0.045, fwd + 0.035];
    if (pose) {
      const off = side < 0 ? pose.footL : pose.footR;
      const hip = vadd(legPath[0], root);
      const foot = vadd(legPath[2], off);
      const thigh = Math.hypot(...vsub(legPath[1], legPath[0])), shin = Math.hypot(...vsub(legPath[2], legPath[1]));
      const s2 = ik2(hip, foot, thigh, shin, [side * 0.15, 0, 1]);
      legPath = [hip, s2.joint, s2.end];
      shoeAt = vadd(shoeAt, vsub(s2.end, [hx * 1.1 + side * 0.02 * st, ankleY - 0.01, fwd]));
    }
    add(P(id, side < 0 ? 'Left leg' : 'Right leg', 'tube', { path: legPath, radii: [lerp(0.088, 0.098, b), 0.064, 0.054], sides: res(5), capStart: false, capEnd: false }, T(), 'pants', { role: 'leg', smoothAngle: 80 }));
    add(P(id.replace('leg', 'shoe'), side < 0 ? 'Left sneaker' : 'Right sneaker', 'blob', { rx: 0.07, ry: 0.05, rz: 0.12, lat: 3, lon: res(4), e1: 0.7 }, T(shoeAt, [0, side * -8, 0]), 'shoes', { role: 'shoe', smoothAngle: 60 }));
  }
  const hipR = lerp(0.12, 0.14, b), waistR = lerp(0.125, 0.105, b), chestR = lerp(0.15, 0.135, b) * sw;
  add(P('pelvis', 'Pelvis (pants)', 'lathe', { profile: [[hipR * 0.88, hipY - 0.075], [hipR * 1.0, hipY - 0.01], [waistR * 0.82, waistY - 0.03]], segments: res(7), sx: 1, sz: 0.74, capBottom: true }, T(), 'pants', { role: 'leg', smoothAngle: 70 }));
  add(P('torso', 'Torso (jacket)', 'lathe', { profile: [[hipR * 1.1, hipY - 0.005], [waistR * 1.06, waistY], [chestR, chestY], [shX * 0.98, shoulderY], [0.046, neckTop + 0.06]], segments: res(6), sx: 1, sz: 0.74 }, T(), 'identity', { role: 'torso', smoothAngle: 65 }));
  if (p.apron >= 0.5) {
    const wz = Math.max(hipR, waistR) * 0.74 + 0.014;
    add(P('apron', 'Waist apron', 'plate', { outline: [[-0.115, -0.2], [0.115, -0.2], [0.125, -0.02], [0.1, 0.03], [-0.1, 0.03], [-0.125, -0.02]] as Vec2[] }, T([0, waistY - 0.02, wz], [-6, 0, 0]), 'apron', { role: 'apron', smoothAngle: 0 }));
    add(P('emblem', 'Apron emblem (bowl)', 'plate', { outline: [[-0.045, 0.012], [0.045, 0.012], [0.032, -0.02], [0.012, -0.03], [-0.012, -0.03], [-0.032, -0.02]] as Vec2[] }, T([0, waistY - 0.1, wz + 0.012], [-6, 0, 0]), 'emblem', { role: 'emblem', smoothAngle: 0 }));
  }
  const sleeve = (id: string, name: string, a: Vec3, el: Vec3, w: Vec3) => {
    const r0: Vec3 = [a[0] * 0.72, a[1] + 0.005, a[2]];
    add(P(`${id}_sleeve`, `${name} sleeve`, 'tube', { path: [r0, el, lerp3(el, w, 0.38)], radii: [0.064, 0.052, 0.047], sides: res(5), capStart: false, capEnd: false }, T(), 'identity', { role: 'arm', smoothAngle: 85 }));
    add(P(`${id}_forearm`, `${name} forearm`, 'tube', { path: [lerp3(el, w, 0.2), lerp3(el, w, 1.04)], radii: [0.039, 0.033], sides: res(4), capStart: false, capEnd: false }, T(), 'skin', { role: 'arm', smoothAngle: 95 }));
    add(P(`${id}_hand`, `${name} hand`, 'blob', { rx: 0.046, ry: 0.05, rz: 0.043, lat: 3, lon: res(3) }, T(lerp3(el, w, 1.12)), 'skin', { role: 'hand', smoothAngle: 70 }));
  };
  const rS: Vec3 = [shX, shoulderY - 0.03, 0];
  const relaxedE: Vec3 = [shX + 0.05, shoulderY - 0.22, 0.0], relaxedW: Vec3 = [shX + 0.04, waistY - 0.12, 0.03];
  const poseE: Vec3 = item === 3 ? [shX + 0.1, chestY - 0.1, 0.07] : item === 4 || item === 0 ? [shX + 0.08, shoulderY - 0.2, 0.04] : [shX + 0.11, chestY - 0.12, 0.08];
  const poseW: Vec3 = item === 3 ? [0.05, chestY - 0.02, chestR * 0.74 + 0.09] : item === 4 || item === 0 ? [shX + 0.05, waistY - 0.05, 0.08] : [0.13, headY - headR * 1.05, front + 0.03];
  let rElbow = lerp3(relaxedE, poseE, e), rWrist = lerp3(relaxedW, poseW, e);
  const lS: Vec3 = [-shX, shoulderY - 0.03, 0];
  let lElbow = lerp3([-shX - 0.05, shoulderY - 0.22, 0.0], [-shX - 0.13, waistY + 0.02, -0.04], e);
  let lWrist = lerp3([-shX - 0.04, waistY - 0.12, 0.03], [-hipR - 0.02, hipY + 0.07, 0.03], e);
  let rSw = rS, lSw = lS;
  if (pose) {
    const upper = 0.2, fore = 0.2;
    rSw = bodyToWorld(rS); lSw = bodyToWorld(lS);
    const rr = ik2(rSw, bodyToWorld(vadd(rS, pose.handR)), upper, fore, [0.6, -0.3, -1]);
    const ll = ik2(lSw, bodyToWorld(vadd(lS, pose.handL)), upper, fore, [-0.6, -0.3, -1]);
    rElbow = rr.joint; rWrist = rr.end; lElbow = ll.joint; lWrist = ll.end;
  }
  sleeve('arm_r', 'Right', rSw, rElbow, rWrist);
  sleeve('arm_l', 'Left', lSw, lElbow, lWrist);
  if (pose) {
    const eg = Math.max(0.05, Math.min(1, pose.egg));
    const at = vadd(lerp3(rElbow, rWrist, 1.25), [0, 0.01, 0.015]);
    add(P('egg', 'Egg', 'blob', { rx: 0.055, ry: 0.07, rz: 0.055, lat: 3, lon: 3 }, T(at, [0, 0, 0], [eg, eg, eg]), 'egg', { role: 'egg', smoothAngle: 80 }));
  }
  const h0 = pose ? lWrist : rWrist;
  if (item === 1 || item === 2) {
    const ladle = item === 2; const len = ladle ? 0.2 : 0.14;
    const tip: Vec3 = pose ? [h0[0] - 0.01, h0[1] + len * 0.8, h0[2] + 0.04] : [lerp(h0[0], ladle ? 0.15 : 0.06, e), h0[1] + lerp(len, len * 0.65, e), h0[2] + lerp(0.02, 0.0, e)];
    add(P('spoon', ladle ? 'Ladle handle' : 'Tasting spoon', 'tube', { path: [[h0[0], h0[1] - 0.06, h0[2] + 0.02], tip], radii: [ladle ? 0.014 : 0.012, 0.01], sides: 3, capStart: false }, T(), 'steel', { role: 'spoon', smoothAngle: 0 }));
    if (!ladle) add(P('spoon_bowl', 'Spoon bowl', 'plate', { outline: polygon(5, 0.036, 0.046) }, T([tip[0], tip[1] + 0.01, tip[2] + 0.02], [lerp(-90, -115, e), 0, 0]), 'steel', { role: 'spoon', smoothAngle: 0 }));
    else add(P('spoon_bowl', 'Ladle bowl', 'plate', { outline: polygon(5, 0.06, 0.06) }, T([tip[0], tip[1] + 0.01, tip[2] + 0.04], [lerp(-90, -115, e), 0, 0]), 'steel', { role: 'spoon', smoothAngle: 0 }));
  } else if (item === 3) {
    add(P('notebook', 'Notebook', 'box', { w: 0.15, h: 0.19, d: 0.025 }, T([h0[0] - 0.02, h0[1] + 0.04, h0[2] + 0.02], [-18, -10, 6]), 'prop', { role: 'spoon', smoothAngle: 0 }));
  } else if (item === 4) {
    add(P('towel', 'Towel', 'plate', { outline: [[-0.05, -0.2], [0.05, -0.2], [0.055, 0.0], [0.03, 0.04], [-0.03, 0.04], [-0.055, 0.0]] as Vec2[] }, T([shX * 0.62, shoulderY - 0.07, Math.max(chestR, shX) * 0.74 + 0.006], [-14, 0, 4]), 'prop', { role: 'spoon', smoothAngle: 0 }));
    add(P('towel_back', 'Towel (back)', 'plate', { outline: [[-0.05, -0.16], [0.05, -0.16], [0.055, 0.0], [-0.055, 0.0]] as Vec2[] }, T([shX * 0.62, shoulderY - 0.05, -Math.max(chestR, shX) * 0.74 - 0.006], [14, 0, 4]), 'prop', { role: 'spoon', smoothAngle: 0 }));
  }
  add(P('head', 'Head', 'blob', { rx: headR, ry: headR * 1.03, rz: headR * 0.95, lat: res(4), lon: res(7) }, T([0, headY, headZ]), 'skin', { role: 'head', smoothAngle: 75, deform: { taper: 0.2 } }));
  const es = p.eyeSize * hs;
  const eyeY = headY - 0.025 * hs, eyeX = 0.078 * hs, ez = front - 0.01;
  const face = (id: string, name: string, outline: Vec2[], x: number, y: number, dz: number, m: string, ry: number, mirror = true, rz = 0) =>
    add(P(id, name, 'plate', { outline }, T([x, y, ez + dz], [0, ry, rz]), m, { role: id === 'mouth' || id === 'blush' ? 'face' : 'eye', mirror, smoothAngle: 0 }));
  const sc = (o: Vec2[], s: number): Vec2[] => o.map(([x, y]) => [x * s, y * s]);
  face('eye', 'Eye white', sc([[-0.045, -0.05], [0.045, -0.05], [0.058, 0.01], [0.045, 0.055], [-0.045, 0.06], [-0.058, 0.012]], es), eyeX, eyeY, 0.0, 'eyeWhite', 16);
  face('iris', 'Iris', sc(polygon(5, 0.034, 0.048), es), eyeX - 0.004, eyeY - 0.004 * es, 0.008, 'iris', 16);
  face('pupil', 'Pupil', sc(polygon(4, 0.015, 0.022), es), eyeX - 0.004, eyeY - 0.004 * es, 0.014, 'pupil', 16);
  face('shine', 'Eye shine', sc(polygon(4, 0.011, 0.013), es), eyeX + 0.012 * es, eyeY + 0.02 * es, 0.019, 'shine', 16);
  face('lash', 'Upper lash', sc([[-0.064, 0.03], [0.0, 0.072], [0.064, 0.05], [0.07, 0.068], [0.0, 0.088], [-0.066, 0.048]], es), eyeX, eyeY, 0.012, 'pupil', 16);
  face('brow', 'Brow', [[-0.04, 0], [0.04, 0.012], [0.042, 0.022], [-0.04, 0.013]], eyeX, eyeY + 0.09 * es, 0.006, 'hair', 16, true, -lerp(0, 10, 1 - p.smile));
  const sm = p.smile;
  face('mouth', 'Mouth', sm > 0.15
    ? [[-0.032, 0], [0.032, 0], [0.022, -0.026 * sm - 0.004], [0, -0.034 * sm - 0.004], [-0.022, -0.026 * sm - 0.004]]
    : [[-0.024, 0.002], [0.024, 0.002], [0.024, -0.006], [-0.024, -0.006]], 0, headY - 0.12 * hs, -0.035, 'mouth', 0, false);
  if (p.blush >= 0.5) face('blush', 'Blush', polygon(4, 0.026, 0.011), eyeX + 0.03 * hs, eyeY - 0.07 * hs, -0.02, 'blush', 26);
  const hv = p.hairVolume, sp = p.hairSpikiness, hy = headY, hz = headZ;
  const longHair = hairStyle === 1;
  const ryH = headR * 1.03;
  const headRadiusAt = (yf: number) => headR * Math.sqrt(Math.max(0, 1 - yf * yf)) * (1 + 0.2 * yf);
  const th = 1.1 * hv;
  add(P('hair', 'Hair cap', 'lathe', { profile: [[headRadiusAt(0.1) * th, 0.1 * ryH], [headRadiusAt(0.55) * th, 0.55 * ryH], [headRadiusAt(0.85) * th + 0.004, 0.85 * ryH], [0, ryH * (1 + 0.1 * hv)]], segments: res(6), sz: 0.95 },
    T([0, hy, hz], [-20, 0, 0]), 'hair', { role: 'hair', smoothAngle: 75 }));
  add(P('hair_back', longHair ? 'Long hair (back)' : 'Hair (back)', 'blob', longHair
    ? { rx: headR * 1.12 * hv, ry: headR * 1.5 * hv, rz: headR * 0.8 * hv, lat: 3, lon: res(4) }
    : { rx: headR * 1.07 * hv, ry: headR * 0.98 * hv, rz: headR * 0.86 * hv, lat: 3, lon: res(4) },
  T([0, hy - (longHair ? 0.16 : 0.015) * hs, hz - headR * (longHair ? 0.34 : 0.24)], [longHair ? 6 : 12, 0, 0]), 'hair', { role: 'hair', smoothAngle: 70 }));
  const spike = (id: string, name: string, rootPt: Vec3, mid: Vec3, tip: Vec3, r: number, role = 'hair') =>
    add(P(id, name, 'tube', { path: [rootPt, mid, tip].map(([x, y, z]) => [x * hs, hy + y * hs, hz + z * hs] as Vec3), radii: [r * hs * hv, r * 0.55 * hs * hv, 0], sides: 3, capStart: false }, T(), 'hair', { role, smoothAngle: 40 }));
  const bl = p.bangs;
  spike('bang_c', 'Bang (centre)', [0.0, 0.17, 0.1], [0.01, 0.13, 0.2], [0.02, 0.17 - 0.2 * bl, 0.215], 0.06, 'bangs');
  spike('bang_l', 'Bang (left)', [-0.07, 0.16, 0.09], [-0.09, 0.11, 0.19], [-0.11, 0.17 - 0.21 * bl, 0.19], 0.055, 'bangs');
  spike('bang_r', 'Bang (right)', [0.07, 0.16, 0.09], [0.1, 0.12, 0.18], [0.13, 0.16 - 0.17 * bl, 0.18], 0.05, 'bangs');
  const sideLen = longHair ? 0.42 : hairStyle === 3 ? 0.06 : 0.13 * sp;
  spike('side_l', 'Side lock (left)', [-0.17, 0.08, 0.04], [-0.21, -0.02, 0.06], [-0.2, -sideLen - 0.03, 0.08], longHair ? 0.065 : 0.05);
  spike('side_r', 'Side lock (right)', [0.17, 0.08, 0.04], [0.21, -0.02, 0.06], [0.2, -sideLen - 0.03, 0.08], longHair ? 0.065 : 0.05);
  if (hairStyle === 0) {
    if (headwear !== 2) spike('spike_top', 'Top spike', [0.0, 0.16, -0.02], [0.02, 0.26, -0.06], [0.04, 0.22 + 0.16 * sp, -0.12], 0.07);
    spike('spike_bl', 'Back spike (left)', [-0.08, 0.12, -0.12], [-0.14, 0.17, -0.2], [-0.16 - 0.08 * sp, 0.18 + 0.06 * sp, -0.24 - 0.08 * sp], 0.065);
    spike('spike_br', 'Back spike (right)', [0.08, 0.12, -0.12], [0.15, 0.15, -0.2], [0.2 + 0.08 * sp, 0.13 + 0.05 * sp, -0.22 - 0.08 * sp], 0.065);
  } else if (hairStyle === 2) {
    add(P('ponytail', 'Ponytail', 'tube', { path: ([[0, 0.14, -0.17], [0.02, 0.2, -0.3], [0.05, 0.02, -0.36], [0.03, -0.2 - 0.06 * sp, -0.32]] as Vec3[]).map(([x, y, z]) => [x * hs, hy + y * hs, hz + z * hs] as Vec3), radii: [0.06 * hs * hv, 0.075 * hs * hv, 0.05 * hs * hv, 0], sides: 4, capStart: false }, T(), 'hair', { role: 'hair', smoothAngle: 80 }));
  }
  const bandY = hy + 0.1 * hs;
  if (headwear === 1 || headwear === 3) {
    const bandana = headwear === 3;
    add(P('headband', bandana ? 'Bandana' : 'Headband', 'lathe', { profile: bandana ? [[headR * 1.06, -0.035 * hs], [headR * 1.0, 0.06 * hs]] : [[headR * 1.04, -0.02 * hs], [headR * 1.04, 0.02 * hs]], segments: res(7), sx: 1.07 * hv, sz: 1.05 * hv }, T([0, bandY, hz - 0.012], [-12, 0, 0]), 'band', { role: 'headband', smoothAngle: 60 }));
    const L = bandana ? 0.45 : p.headbandTails; const bz = hz - headR * 1.05;
    if (L > 0.05) for (const [side, id] of [[-1, 'ribbon_l'], [1, 'ribbon_r']] as const) {
      add(P(id, side < 0 ? 'Headband tail (left)' : 'Headband tail (right)', 'tube', {
        path: [[side * 0.02, bandY - 0.01, bz], [side * 0.07 * L, bandY - 0.1 * L, bz - 0.13 * L], [side * 0.1 * L, bandY - 0.26 * L, bz - 0.2 * L]],
        radii: [0.034, 0.03, 0.0], sides: 3, flatten: 0.3, capStart: false,
      }, T(), 'band', { role: 'ribbon', smoothAngle: 50 }));
    }
  } else if (headwear === 2) {
    add(P('headband', 'Cap', 'lathe', { profile: [[headR * 1.1, 0], [headR * 1.02, 0.07 * hs], [headR * 0.6, 0.13 * hs], [0, 0.145 * hs]], segments: res(7), sx: 1.05 * hv, sz: 1.05 * hv }, T([0, hy + 0.06 * hs, hz - 0.02], [-8, 0, 0]), 'band', { role: 'headband', smoothAngle: 70 }));
    add(P('cap_brim', 'Cap brim', 'plate', { outline: [[-0.12, 0], [0.12, 0], [0.09, 0.1], [0, 0.13], [-0.09, 0.1]].map(([x, y]) => [x * hs, y * hs]) as Vec2[] }, T([0, hy + 0.085 * hs, hz + headR * 0.92], [98, 0, 0]), 'band', { role: 'headband', smoothAngle: 0 }));
  }
  if (pose) for (const part of parts) {
    if (POSED_WORLD_IDS.test(part.id)) continue;
    if (part.id === 'pelvis') { part.transform = { ...part.transform, t: vadd(part.transform.t, root) }; continue; }
    if (HEAD_IDS.test(part.id)) pitchPart(part, [0, neckTop, 0], pose.headPitch);
    pitchPart(part, leanPivot, pose.lean);
    part.transform = { ...part.transform, t: vadd(part.transform.t, root) };
  }
  const k = p.height;
  if (k !== 1) for (const part of parts) {
    if (part.kind === 'tube') part.params = { ...part.params, path: (part.params.path as Vec3[]).map(v => v.map(c => c * k) as Vec3), radii: (part.params.radii as number[]).map(r => r * k) };
    else if (part.kind === 'lathe') part.params = { ...part.params, profile: (part.params.profile as Vec2[]).map(([r, y]) => [r * k, y * k]) };
    part.transform = { ...part.transform, t: part.transform.t.map(c => c * k) as Vec3, s: part.kind === 'tube' || part.kind === 'lathe' ? part.transform.s : part.transform.s.map(c => c * k) as Vec3 };
  }
  return parts;
}
