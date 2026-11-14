// Animation authoring (Stage 1: named poses + clips, previewed live and exported
// as baked vertex keyframes). A Pose drives the player rig: feet and hands are
// IK targets, the upper body leans about the hips and the head pitches about the
// neck. Clips are keyframed Poses stored in the asset document, so they are
// edited, versioned and saved in the same file as the character.
import type { AssetDoc } from './doc';
import type { Vec3 } from './geom';

export interface BossPose {
  wingL: number; wingR: number; reach: number; tail: number;
  jaw: number; headRoll: number; flame: number;
}
export const REST_BOSS_POSE: BossPose = { wingL: 0, wingR: 0, reach: 0, tail: 0, jaw: 0, headRoll: 0, flame: 0 };
export const BOSS_FIELDS: { key: keyof BossPose; label: string; min: number; max: number; step: number }[] = [
  { key: 'wingL', label: 'Left wing spread', min: -90, max: 90, step: 1 },
  { key: 'wingR', label: 'Right wing spread', min: -90, max: 90, step: 1 },
  { key: 'reach', label: 'Wing reach', min: 0, max: 1, step: 0.01 },
  { key: 'tail', label: 'Tail pitch', min: -60, max: 60, step: 1 },
  { key: 'jaw', label: 'Beak opening', min: 0, max: 1, step: 0.01 },
  { key: 'headRoll', label: 'Head tilt', min: -45, max: 45, step: 1 },
  { key: 'flame', label: 'Blackflame curl', min: 0, max: 1, step: 0.01 },
];
export interface Pose {
  boss?: BossPose; // independent boss rig; omitted by historical/player clips
  root: Vec3; // visual-only pelvis offset (bob, crouch, lunge); clips must return it to 0 (no root motion)
  lean: number; // upper-body pitch, degrees, + = forward
  headPitch: number; // degrees, + = nod down
  footL: Vec3; footR: Vec3; // offset from the rest foot position: [x, lift, z]
  handL: Vec3; handR: Vec3; // hand target relative to the shoulder, body space
  egg: number; // 0..1 scale of the egg held in the right hand (0.05 = released)
}
export type Ease = 'linear' | 'smooth';
export interface PoseKey { t: number; pose: Pose; ease?: Ease }
export interface ClipDoc { id: string; name: string; duration: number; loop: boolean; keys: PoseKey[]; engineState?: string; notes?: string }

export const POSE_FIELDS: { key: keyof Pose; label: string; kind: 'vec' | 'num'; step: number }[] = [
  { key: 'root', label: 'Body offset (x, y, z)', kind: 'vec', step: 0.01 },
  { key: 'lean', label: 'Lean °', kind: 'num', step: 1 },
  { key: 'headPitch', label: 'Head pitch °', kind: 'num', step: 1 },
  { key: 'footL', label: 'Left foot (x, lift, z)', kind: 'vec', step: 0.01 },
  { key: 'footR', label: 'Right foot (x, lift, z)', kind: 'vec', step: 0.01 },
  { key: 'handL', label: 'Left hand from shoulder', kind: 'vec', step: 0.01 },
  { key: 'handR', label: 'Right hand from shoulder', kind: 'vec', step: 0.01 },
  { key: 'egg', label: 'Egg in hand (0..1)', kind: 'num', step: 0.05 },
];

export const REST_POSE: Pose = {
  root: [0, 0, 0], lean: 0, headPitch: 0, footL: [0, 0, 0], footR: [0, 0, 0],
  handL: [-0.04, -0.31, 0.03], handR: [0.04, -0.31, 0.03], egg: 1,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lv = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return { root: lv(a.root, b.root, t), lean: lerp(a.lean, b.lean, t), headPitch: lerp(a.headPitch, b.headPitch, t), footL: lv(a.footL, b.footL, t), footR: lv(a.footR, b.footR, t), handL: lv(a.handL, b.handL, t), handR: lv(a.handR, b.handR, t), egg: lerp(a.egg, b.egg, t), ...((a.boss || b.boss) ? { boss: Object.fromEntries(BOSS_FIELDS.map(f => [f.key, lerp(a.boss?.[f.key] ?? 0, b.boss?.[f.key] ?? 0, t)])) as unknown as BossPose } : {}) };
}

/** Sample a clip at time t (seconds). Loops wrap; one-shots clamp. */
export function sampleClip(c: ClipDoc, t: number): Pose {
  const keys = [...c.keys].sort((a, b) => a.t - b.t);
  if (!keys.length) return REST_POSE;
  let tt = c.loop ? ((t % c.duration) + c.duration) % c.duration : Math.min(c.duration, Math.max(0, t));
  if (tt <= keys[0].t) return keys[0].pose;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (tt >= a.t && tt <= b.t) {
      let u = b.t > a.t ? (tt - a.t) / (b.t - a.t) : 0;
      if ((b.ease ?? 'smooth') === 'smooth') u = u * u * (3 - 2 * u);
      return lerpPose(a.pose, b.pose, u);
    }
  }
  return keys[keys.length - 1].pose;
}

const P = (o: Partial<Pose>): Pose => ({ ...REST_POSE, ...o });
const k = (t: number, o: Partial<Pose>, ease?: Ease): PoseKey => ({ t, pose: P(o), ease });

/** Starter clips for the player rig: the motions the game already has states for. */
export function defaultPlayerClips(): ClipDoc[] {
  // walk: a quick, bouncy jog (8 keys per cycle). Contact -> down (absorb) -> passing (knee drive)
  // -> up (float), then the mirror for the other leg. Bent arms pump opposite the legs.
  // Stride stays inside the leg's reach (IK), so the planted foot never floats.
  const V = (x: number, y: number, z: number): Vec3 => [x, y, z];
  const step = (side: 1 | -1) => {
    const fwd = side === 1 ? 'footL' : 'footR', back = side === 1 ? 'footR' : 'footL';
    const sameHand = side === 1 ? 'handL' : 'handR', oppHand = side === 1 ? 'handR' : 'handL';
    const hx = (h: string) => (h === 'handR' ? 1 : -1);
    return [
      { [fwd]: V(0, 0, 0.155), [back]: V(0, 0.03, -0.17), [oppHand]: V(0.06 * hx(oppHand), -0.2, 0.15), [sameHand]: V(0.06 * hx(sameHand), -0.25, -0.13), root: V(0, -0.012, 0), lean: 8, headPitch: -3 },
      { [fwd]: V(0, 0, 0.1), [back]: V(0, 0.07, -0.1), [oppHand]: V(0.055 * hx(oppHand), -0.21, 0.1), [sameHand]: V(0.055 * hx(sameHand), -0.25, -0.08), root: V(0, -0.035, 0), lean: 9, headPitch: -2 },
      { [fwd]: V(0, 0, 0.0), [back]: V(0, 0.13, 0.04), [oppHand]: V(0.05 * hx(oppHand), -0.24, 0.02), [sameHand]: V(0.05 * hx(sameHand), -0.24, 0.02), root: V(0, 0.02, 0), lean: 8, headPitch: -1 },
      { [fwd]: V(0, 0.015, -0.11), [back]: V(0, 0.08, 0.14), [oppHand]: V(0.055 * hx(oppHand), -0.25, -0.09), [sameHand]: V(0.055 * hx(sameHand), -0.21, 0.11), root: V(0, 0.03, 0), lean: 9, headPitch: -2 },
    ] as Partial<Pose>[];
  };
  const walkKeys = [...step(1), ...step(-1)].map((p, i) => k(i * 0.05, p));
  walkKeys.push(k(0.4, step(1)[0]));
  const windup: Partial<Pose> = { handR: [0.06, 0.12, -0.17], handL: [-0.1, -0.06, 0.22], lean: -8, footL: [0, 0, 0.12], footR: [0, 0, -0.08], root: [0, -0.02, 0], headPitch: -4 };
  return [
    { id: 'idle', name: 'Idle (breathing)', duration: 2, loop: true, engineState: 'standing', keys: [k(0, { root: [0, 0, 0] }), k(1, { root: [0, 0.008, 0], headPitch: -1.5, handR: [0.045, -0.3, 0.035], handL: [-0.045, -0.3, 0.035] }), k(2, { root: [0, 0, 0] })] },
    { id: 'walk', name: 'Walk (jog)', duration: 0.4, loop: true, engineState: 'moving (vx/vz != 0), walk speed 4 units/s', notes: 'Feet cover about 1.8 units/s; for the game\'s 4 units/s the call site can play this clip faster (time x speed/1.8) to keep feet planted.', keys: walkKeys },
    { id: 'dodge', name: 'Dodge', duration: 0.42, loop: false, engineState: 'dodgeTime > 0 (0.18 s burst at 10 units/s), then recovery', notes: 'Visual only: the body offset returns to zero; the game moves the player.', keys: [
      k(0, {}),
      k(0.04, { root: [0, -0.07, 0], lean: 12, headPitch: -6, footL: [-0.02, 0, 0.02], footR: [0.02, 0, 0.0], handR: [0.08, -0.22, 0.1], handL: [-0.08, -0.22, 0.1] }),
      k(0.09, { root: [0, -0.1, 0.08], lean: 24, headPitch: -16, footL: [-0.03, 0.03, 0.17], footR: [0.03, 0.09, -0.2], handR: [0.14, -0.18, -0.2], handL: [-0.14, -0.18, -0.2] }),
      k(0.17, { root: [0, -0.12, 0.06], lean: 20, headPitch: -12, footL: [-0.04, 0, 0.16], footR: [0.04, 0.02, -0.19], handR: [0.24, -0.12, -0.08], handL: [-0.24, -0.12, -0.08] }),
      k(0.27, { root: [0, -0.04, 0.02], lean: 6, headPitch: -4, footL: [-0.02, 0, 0.06], footR: [0.02, 0.04, -0.04], handR: [0.08, -0.27, 0.05], handL: [-0.08, -0.27, 0.05] }),
      k(0.34, { root: [0, 0.012, 0], lean: -3, headPitch: 1 }),
      k(0.42, {})] },
    { id: 'throw_charge', name: 'Throw charge (hold)', duration: 0.5, loop: true, engineState: 'charging', keys: [k(0, windup), k(0.25, { ...windup, handR: [0.06, 0.14, -0.18], root: [0, -0.025, 0] }), k(0.5, windup)] },
    { id: 'throw', name: 'Throw egg', duration: 0.66, loop: false, engineState: 'throw released', notes: 'The egg leaves the hand at 0.42 s; the flying egg is the game\'s projectile.', keys: [
      k(0, {}), k(0.12, { handR: [0.08, -0.15, 0.05] }), k(0.3, windup),
      k(0.4, { handR: [0.03, 0.1, 0.3], handL: [-0.12, -0.18, 0.05], lean: 12, headPitch: -6, footL: [0, 0, 0.12], footR: [0, 0.02, -0.08], root: [0, -0.03, 0.02], egg: 1 }, 'linear'),
      k(0.43, { handR: [0.01, 0.04, 0.31], handL: [-0.12, -0.2, 0.03], lean: 14, headPitch: -6, footL: [0, 0, 0.12], footR: [0, 0.03, -0.06], root: [0, -0.03, 0.02], egg: 0.05 }, 'linear'),
      k(0.54, { handR: [-0.1, -0.12, 0.24], handL: [-0.12, -0.25, -0.05], lean: 15, headPitch: -4, footL: [0, 0, 0.12], footR: [0, 0.03, -0.04], root: [0, -0.03, 0.02], egg: 0.05 }),
      k(0.62, { egg: 0.05 }), k(0.66, { egg: 1 })] },
  ];
}

export interface ClipCheck { severity: 'error' | 'warning' | 'info'; message: string }
/** Animation correctness checks that do not need geometry. */
export function checkClip(c: ClipDoc): ClipCheck[] {
  const out: ClipCheck[] = [];
  if (!(c.duration > 0) || c.duration > 30) out.push({ severity: 'error', message: `Duration ${c.duration}s must be in (0, 30].` });
  if (c.keys.length < 2) out.push({ severity: 'error', message: 'A clip needs at least two keys.' });
  const ts = c.keys.map(x => x.t);
  if (ts.some((t, i) => i > 0 && t < ts[i - 1])) out.push({ severity: 'warning', message: 'Keys are out of order (they are sorted when sampled).' });
  if (ts.some(t => t < 0 || t > c.duration + 1e-9)) out.push({ severity: 'error', message: 'A key lies outside the clip duration.' });
  const first = sampleClip(c, 0), last = sampleClip({ ...c, loop: false }, c.duration);
  const diff = maxPoseDiff(first, last);
  if (c.loop && diff > 1e-3) out.push({ severity: 'warning', message: `Loop seam: first and last poses differ by ${diff.toFixed(3)}; the loop will pop.` });
  const endRoot = Math.hypot(...last.root);
  if (!c.loop && endRoot > 1e-3) out.push({ severity: 'error', message: `Root motion: the body offset ends at ${endRoot.toFixed(3)}. Visual clips must end at zero; movement belongs to the game simulation.` });
  let maxRoot = 0; for (let i = 0; i <= 60; i++) maxRoot = Math.max(maxRoot, Math.hypot(...sampleClip(c, (i / 60) * c.duration).root));
  if (maxRoot > 0.25) out.push({ severity: 'warning', message: `Visual body offset peaks at ${maxRoot.toFixed(2)} units; large offsets can make hits look misaligned with the collision circle.` });
  out.push({ severity: 'info', message: `Max visual body offset ${maxRoot.toFixed(3)} units (combat and collision are unaffected).` });
  return out;
}
export function maxPoseDiff(a: Pose, b: Pose) {
  let m = Math.abs(a.lean - b.lean) / 100 + Math.abs(a.headPitch - b.headPitch) / 100 + Math.abs(a.egg - b.egg);
  for (const key of ['root', 'footL', 'footR', 'handL', 'handR'] as const) for (let i = 0; i < 3; i++) m = Math.max(m, Math.abs(a[key][i] - b[key][i]));
  for (const f of BOSS_FIELDS) m = Math.max(m, Math.abs((a.boss?.[f.key] ?? 0) - (b.boss?.[f.key] ?? 0)) / (f.max > 1 ? 100 : 1));
  return m;
}

export const clipsOf = (doc: AssetDoc): ClipDoc[] => ((doc as any).animations ?? []) as ClipDoc[];
export const supportsPoses = (doc: AssetDoc) => doc.template?.id === 'anime_player' || doc.template?.id === 'anime_june' || (doc.template?.id === 'golden_chicken' && doc.template.version >= 4);
