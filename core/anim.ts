// Animation authoring (Stage 2: expressive cartoon/Spyro-tier rig + clips).
// A Pose drives the player or boss rig: IK feet/hands, upper-body lean/twist/roll,
// head pitch/yaw/roll, volume-preserving squash & stretch, ankle heel/toe pitch,
// and secondary-motion ribbon/tail lag. Clips support linear, smooth, snap,
// anticipation, and overshoot easing curves.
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
  // Optional expressive channels (default 0; backward-compatible with historical clips)
  twist?: number; // torso yaw/contrapposto twist, degrees (-45..45)
  roll?: number; // body banking / hip sway roll, degrees (-35..35)
  headYaw?: number; // head left/right glance, degrees (-45..45)
  headRoll?: number; // head cheeky tilt, degrees (-35..35)
  squash?: number; // volume-preserving squash(-) / stretch(+), -0.35..0.35
  footPitchL?: number; // left ankle heel-strike(+) / toe-off(-), degrees (-45..45)
  footPitchR?: number; // right ankle heel-strike(+) / toe-off(-), degrees (-45..45)
  ribbonLag?: number; // secondary motion whip/trail for ribbons, ponytail, apron (-1..1)
}

export const EXPRESSIVE_FIELDS: { key: 'twist' | 'roll' | 'headYaw' | 'headRoll' | 'squash' | 'footPitchL' | 'footPitchR' | 'ribbonLag'; min: number; max: number }[] = [
  { key: 'twist', min: -45, max: 45 },
  { key: 'roll', min: -35, max: 35 },
  { key: 'headYaw', min: -45, max: 45 },
  { key: 'headRoll', min: -35, max: 35 },
  { key: 'squash', min: -0.35, max: 0.35 },
  { key: 'footPitchL', min: -45, max: 45 },
  { key: 'footPitchR', min: -45, max: 45 },
  { key: 'ribbonLag', min: -1, max: 1 },
];

export type Ease = 'linear' | 'smooth' | 'snap' | 'anticipation' | 'overshoot';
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

export function evalEase(u: number, ease: Ease = 'smooth'): number {
  if (ease === 'linear') return u;
  if (ease === 'snap') { const inv = 1 - u; return 1 - inv * inv * inv; }
  if (ease === 'anticipation') return u * u * (2.4 * u - 1.4);
  if (ease === 'overshoot') { const m = u - 1; return 1 + 2.1 * m * m * m + 1.1 * m * m; }
  return u * u * (3 - 2 * u); // smoothstep
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {
    root: lv(a.root, b.root, t), lean: lerp(a.lean, b.lean, t), headPitch: lerp(a.headPitch, b.headPitch, t),
    footL: lv(a.footL, b.footL, t), footR: lv(a.footR, b.footR, t),
    handL: lv(a.handL, b.handL, t), handR: lv(a.handR, b.handR, t), egg: lerp(a.egg, b.egg, t),
    ...((a.boss || b.boss) ? { boss: Object.fromEntries(BOSS_FIELDS.map(f => [f.key, lerp(a.boss?.[f.key] ?? 0, b.boss?.[f.key] ?? 0, t)])) as unknown as BossPose } : {}),
  };
  for (const f of EXPRESSIVE_FIELDS) {
    if (a[f.key] !== undefined || b[f.key] !== undefined) {
      out[f.key] = lerp(a[f.key] ?? 0, b[f.key] ?? 0, t);
    }
  }
  return out;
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
      const raw = b.t > a.t ? (tt - a.t) / (b.t - a.t) : 0;
      const u = evalEase(raw, b.ease ?? 'smooth');
      return lerpPose(a.pose, b.pose, u);
    }
  }
  return keys[keys.length - 1].pose;
}

const P = (o: Partial<Pose>): Pose => ({ ...REST_POSE, ...o });
const k = (t: number, o: Partial<Pose>, ease?: Ease): PoseKey => ({ t, pose: P(o), ease });

/**
 * Starter clips for the player rig (Stage 2: Spyro-tier expressive animation).
 * Includes contrapposto torso twist, banking roll, volume-preserving squash &
 * stretch, dynamic heel-strike/toe-off ankle pitch, curious head glances,
 * anticipation/snap/overshoot curves, and trailing ribbon/ponytail overlap.
 */
export function defaultPlayerClips(): ClipDoc[] {
  const V = (x: number, y: number, z: number): Vec3 => [x, y, z];
  const step = (side: 1 | -1) => {
    const fwd = side === 1 ? 'footL' : 'footR', back = side === 1 ? 'footR' : 'footL';
    const fwdPitch = side === 1 ? 'footPitchL' : 'footPitchR', backPitch = side === 1 ? 'footPitchR' : 'footPitchL';
    const sameHand = side === 1 ? 'handL' : 'handR', oppHand = side === 1 ? 'handR' : 'handL';
    const hx = (h: string) => (h === 'handR' ? 1 : -1);
    return [
      // Contact: heel strike, slight anticipation stretch into impact, contrapposto twist
      {
        [fwd]: V(0, 0.004, 0.165), [back]: V(0, 0.04, -0.175),
        [fwdPitch]: 16, [backPitch]: -20,
        [oppHand]: V(0.065 * hx(oppHand), -0.18, 0.17), [sameHand]: V(0.065 * hx(sameHand), -0.25, -0.15),
        root: V(0.008 * side, -0.015, 0), lean: 11, headPitch: -5,
        twist: -14 * side, roll: 4.5 * side, headYaw: 6 * side, squash: -0.04, ribbonLag: 0.55,
      },
      // Down (absorb): juicy squash, flat planted foot, trailing ribbons bounce up
      {
        [fwd]: V(0, 0, 0.095), [back]: V(0, 0.085, -0.105),
        [fwdPitch]: 0, [backPitch]: -24,
        [oppHand]: V(0.06 * hx(oppHand), -0.20, 0.11), [sameHand]: V(0.06 * hx(sameHand), -0.26, -0.09),
        root: V(0.012 * side, -0.048, 0), lean: 13, headPitch: -3,
        twist: -10 * side, roll: 5.5 * side, headYaw: 4 * side, squash: -0.085, ribbonLag: 0.85,
      },
      // Passing (knee drive): springy rebound upward, neutral twist passing through
      {
        [fwd]: V(0, 0, -0.005), [back]: V(0, 0.145, 0.045),
        [fwdPitch]: -6, [backPitch]: -10,
        [oppHand]: V(0.052 * hx(oppHand), -0.23, 0.01), [sameHand]: V(0.052 * hx(sameHand), -0.23, 0.03),
        root: V(0, 0.022, 0), lean: 10, headPitch: -2,
        twist: 2 * side, roll: 0, headYaw: 0, squash: 0.045, ribbonLag: 0.45,
      },
      // Up (airborne float): peak stretch, toe-off push, opposite arm driving forward
      {
        [fwd]: V(0, 0.022, -0.115), [back]: V(0, 0.095, 0.15),
        [fwdPitch]: -22, [backPitch]: 10,
        [oppHand]: V(0.06 * hx(oppHand), -0.26, -0.10), [sameHand]: V(0.06 * hx(sameHand), -0.19, 0.13),
        root: V(-0.006 * side, 0.042, 0), lean: 12, headPitch: -4,
        twist: 11 * side, roll: -3.5 * side, headYaw: -5 * side, squash: 0.065, ribbonLag: 0.7,
      },
    ] as Partial<Pose>[];
  };
  const walkKeys = [...step(1), ...step(-1)].map((p, i) => k(i * 0.055, p, i % 4 === 2 ? 'snap' : 'smooth'));
  walkKeys.push(k(0.44, step(1)[0], 'smooth'));

  const windup: Partial<Pose> = {
    handR: [0.10, 0.14, -0.20], handL: [-0.12, -0.05, 0.24],
    lean: -10, headPitch: -5, twist: -30, roll: -6, headYaw: 20, headRoll: 4,
    footL: [-0.02, 0.02, 0.13], footR: [0.02, 0, -0.09], footPitchL: 10, footPitchR: 0,
    root: [0, -0.038, -0.02], squash: -0.09, ribbonLag: -0.35,
  };

  return [
    {
      id: 'idle', name: 'Idle (lively stance)', duration: 2.4, loop: true, engineState: 'standing',
      notes: 'Expressive breathing with gentle weight shift, curious head glance, micro squash-stretch, and floating ribbons.',
      keys: [
        k(0.0, { root: [0, 0, 0], lean: 1, squash: 0, roll: 0, headYaw: 0, headRoll: 0, ribbonLag: 0.05 }),
        k(0.55, { root: [0.008, 0.014, 0], lean: -1, headPitch: -3, headYaw: -11, headRoll: 5, twist: -3, roll: 2.5, squash: 0.03, handR: [0.05, -0.285, 0.05], handL: [-0.05, -0.295, 0.04], ribbonLag: 0.2 }),
        k(1.15, { root: [0, -0.006, 0], lean: 2, headPitch: 1, headYaw: -4, headRoll: 1, twist: 0, roll: 0, squash: -0.025, handR: [0.04, -0.315, 0.03], handL: [-0.04, -0.315, 0.03], ribbonLag: -0.05 }),
        k(1.75, { root: [-0.008, 0.015, 0], lean: -1, headPitch: -2.5, headYaw: 10, headRoll: -4.5, twist: 3.5, roll: -2.5, squash: 0.032, handR: [0.052, -0.285, 0.045], handL: [-0.048, -0.29, 0.055], ribbonLag: 0.22 }),
        k(2.4, { root: [0, 0, 0], lean: 1, squash: 0, roll: 0, headYaw: 0, headRoll: 0, ribbonLag: 0.05 }),
      ],
    },
    {
      id: 'walk', name: 'Walk (bouncy sprint)', duration: 0.44, loop: true,
      engineState: 'moving (vx/vz != 0), walk speed 4 units/s',
      notes: 'Contrapposto torso twist, bouncy squash-and-stretch, heel-strike/toe-off ankle pitch, and trailing ribbon whip.',
      keys: walkKeys,
    },
    {
      id: 'dodge', name: 'Dodge (squash-dash)', duration: 0.44, loop: false,
      engineState: 'dodgeTime > 0 (0.18 s burst at 10 units/s), then recovery',
      notes: 'Anticipation crouch, explosive stretched dive with banking & ribbon trail, and springy overshoot settle. Zero root motion.',
      keys: [
        k(0.0, {}),
        k(0.05, { root: [0, -0.085, -0.02], lean: 14, headPitch: -8, twist: -12, roll: 6, squash: -0.15, footL: [-0.02, 0, 0.03], footR: [0.02, 0, -0.02], handR: [0.09, -0.20, 0.12], handL: [-0.09, -0.20, 0.12], ribbonLag: -0.3 }, 'anticipation'),
        k(0.11, { root: [0, -0.075, 0.10], lean: 30, headPitch: -20, twist: 14, roll: -11, headYaw: -8, squash: 0.14, footL: [-0.03, 0.05, 0.18], footR: [0.03, 0.12, -0.21], footPitchL: -18, footPitchR: -28, handR: [0.16, -0.16, -0.22], handL: [-0.16, -0.16, -0.22], ribbonLag: 1.0 }, 'snap'),
        k(0.20, { root: [0, -0.115, 0.07], lean: 24, headPitch: -14, twist: 8, roll: -6, squash: 0.06, footL: [-0.04, 0, 0.16], footR: [0.04, 0.03, -0.18], footPitchL: 14, footPitchR: -16, handR: [0.24, -0.12, -0.08], handL: [-0.24, -0.12, -0.08], ribbonLag: 0.85 }, 'smooth'),
        k(0.29, { root: [0, -0.055, 0.02], lean: 8, headPitch: -4, twist: -3, roll: 2, squash: -0.10, footL: [-0.02, 0, 0.06], footR: [0.02, 0.04, -0.04], handR: [0.08, -0.26, 0.06], handL: [-0.08, -0.26, 0.06], ribbonLag: 0.35 }, 'smooth'),
        k(0.36, { root: [0, 0.018, 0], lean: -4, headPitch: 2, squash: 0.045, ribbonLag: -0.15 }, 'overshoot'),
        k(0.44, {}, 'smooth'),
      ],
    },
    {
      id: 'throw_charge', name: 'Throw charge (coil)', duration: 0.56, loop: true, engineState: 'charging',
      notes: 'Deep coiled pitcher wind-up with pulsing squash tension and fluttering ribbons.',
      keys: [
        k(0.0, windup),
        k(0.28, { ...windup, handR: [0.11, 0.165, -0.22], root: [0, -0.048, -0.025], twist: -34, squash: -0.12, ribbonLag: -0.5 }),
        k(0.56, windup),
      ],
    },
    {
      id: 'throw', name: 'Throw egg (whip)', duration: 0.68, loop: false, engineState: 'throw released',
      notes: 'Pitcher coil -> explosive whip-crack uncoil (egg released at 0.42 s) -> cross-body follow-through & springy settle.',
      keys: [
        k(0.0, {}),
        k(0.10, { handR: [0.08, -0.14, 0.05], twist: -10, squash: -0.04 }),
        k(0.29, { ...windup, twist: -34, squash: -0.12 }, 'anticipation'),
        k(0.39, { handR: [0.04, 0.12, 0.32], handL: [-0.14, -0.16, 0.02], lean: 15, headPitch: -8, twist: 22, roll: 8, headYaw: -12, footL: [0, 0, 0.13], footR: [0, 0.03, -0.09], footPitchR: -18, root: [0, -0.01, 0.04], squash: 0.11, ribbonLag: 0.9, egg: 1 }, 'snap'),
        k(0.43, { handR: [-0.02, 0.04, 0.33], handL: [-0.14, -0.20, -0.02], lean: 18, headPitch: -6, twist: 28, roll: 9, headYaw: -14, footL: [0, 0, 0.13], footR: [0, 0.04, -0.07], footPitchR: -22, root: [0, -0.025, 0.04], squash: 0.08, ribbonLag: 1.0, egg: 0.05 }, 'linear'),
        k(0.53, { handR: [-0.12, -0.14, 0.22], handL: [-0.13, -0.26, -0.07], lean: 16, headPitch: -3, twist: 22, roll: 5, headYaw: -8, footL: [0, 0, 0.11], footR: [0, 0.02, -0.04], root: [0, -0.042, 0.02], squash: -0.07, ribbonLag: 0.55, egg: 0.05 }, 'smooth'),
        k(0.62, { root: [0, 0.012, 0], lean: -2, twist: -4, squash: 0.03, ribbonLag: -0.1, egg: 0.05 }, 'overshoot'),
        k(0.68, { egg: 1 }, 'smooth'),
      ],
    },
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
  for (const f of EXPRESSIVE_FIELDS) m = Math.max(m, Math.abs((a[f.key] ?? 0) - (b[f.key] ?? 0)) / (f.max > 1 ? 100 : 1));
  return m;
}

export const clipsOf = (doc: AssetDoc): ClipDoc[] => ((doc as any).animations ?? []) as ClipDoc[];
export const supportsPoses = (doc: AssetDoc) => doc.template?.id === 'anime_player' || doc.template?.id === 'anime_npc' || doc.template?.id === 'struggle_brother' || doc.template?.id === 'anime_june' || (doc.template?.id === 'golden_chicken' && doc.template.version >= 4);
