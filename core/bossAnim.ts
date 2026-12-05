// Phase-specific visual attack choreography (Stage 2: Spyro-tier anticipation,
// squash-and-stretch, torso twist, banking, snappy impacts & overshoot settles).
// No projectiles, damage or game state.
import { REST_POSE, REST_BOSS_POSE, type BossPose, type Pose, type ClipDoc, type PoseKey, type Ease } from './anim';
export const isBossRig = (doc: { template?: { id: string; version: number } }) => doc.template?.id === 'golden_chicken' && doc.template.version >= 4;
const key = (t: number, boss: Partial<BossPose> = {}, pose: Partial<Pose> = {}, ease?: Ease): PoseKey =>
  ({ t, pose: { ...REST_POSE, ...pose, boss: { ...REST_BOSS_POSE, ...boss } }, ease });
function attack(id: string, name: string, duration: number, keys: PoseKey[], engineState = id): ClipDoc {
  return { id, name, duration, loop: false, engineState, keys: [key(0), ...keys, key(duration, {}, {}, 'smooth')],
    notes: 'Spyro-tier visual attack clip with squash anticipation, snappy strike, secondary overlap and elastic recovery. Returns cleanly to rest pose.' };
}
export function defaultBossClips(phase: number): ClipDoc[] {
  if (phase === 1) return [
    { id: 'idle', name: 'Regal vigil', duration: 2.4, loop: true, keys: [
      key(0),
      key(0.6, { wingL: 6, wingR: 4, tail: -4, headRoll: 3 }, { headPitch: -4, headYaw: -10, twist: -4, squash: 0.04, root: [0, 0.022, 0], ribbonLag: 0.2 }),
      key(1.2, { wingL: 2, wingR: 2, tail: 2, headRoll: 0 }, { headPitch: 1, headYaw: 0, twist: 0, squash: -0.03, root: [0, -0.005, 0], ribbonLag: -0.1 }),
      key(1.8, { wingL: 4, wingR: 7, tail: -5, headRoll: -3 }, { headPitch: -3, headYaw: 11, twist: 4, squash: 0.04, root: [0, 0.024, 0], ribbonLag: 0.25 }),
      key(2.4),
    ], notes: 'Proud breathing, majestic arena survey, halo shimmer, and subtle wing fluff.' },
    attack('golden_cluck', 'Royal decree (cluck)', 1.2, [
      key(0.24, { wingL: 16, wingR: 16, jaw: 0.15, tail: 10 }, { lean: -8, headPitch: -20, squash: -0.12, root: [0, -0.04, 0], ribbonLag: -0.3 }, 'anticipation'),
      key(0.42, { wingL: 34, wingR: 34, jaw: 1, tail: -12 }, { lean: 6, headPitch: 10, squash: 0.14, root: [0, 0.05, 0.04], ribbonLag: 0.8 }, 'snap'),
      key(0.58, { wingL: 18, wingR: 18, jaw: 0.25, tail: 6 }, { lean: -5, headPitch: -12, squash: -0.08, root: [0, -0.02, 0] }, 'smooth'),
      key(0.74, { wingL: 32, wingR: 32, jaw: 0.95, tail: -14 }, { lean: 8, headPitch: 8, squash: 0.13, root: [0, 0.05, 0.05], ribbonLag: 0.75 }, 'snap'),
      key(0.96, { wingL: -4, wingR: -4, jaw: 0, tail: 4 }, { lean: -2, squash: -0.05, ribbonLag: -0.2 }, 'overshoot'),
    ]),
    attack('golden_fire', 'Solar breath', 1.45, [
      key(0.32, { wingL: 32, wingR: 32, tail: 18 }, { lean: -12, headPitch: -26, squash: -0.15, root: [0, -0.05, -0.04], ribbonLag: -0.45 }, 'anticipation'),
      key(0.52, { wingL: 52, wingR: 52, jaw: 1, tail: -14 }, { lean: 16, headPitch: 14, squash: 0.16, twist: 8, root: [0, 0.04, 0.10], ribbonLag: 0.95 }, 'snap'),
      key(0.86, { wingL: 44, wingR: 48, jaw: 0.9, tail: -10 }, { lean: 12, headPitch: 10, squash: 0.08, twist: -8, root: [0, 0.02, 0.08], ribbonLag: 0.65 }, 'smooth'),
      key(1.16, { wingL: -6, wingR: -6, tail: 6 }, { lean: -3, squash: -0.06, ribbonLag: -0.2 }, 'overshoot'),
    ]),
    attack('golden_electric', 'Heavenly thunder', 1.55, [
      key(0.28, { wingL: -18, wingR: -18, tail: 20 }, { lean: 8, headPitch: 10, squash: -0.18, root: [0, -0.06, 0], ribbonLag: -0.5 }, 'anticipation'),
      key(0.54, { wingL: 84, wingR: 84, jaw: 0.85, tail: -18 }, { lean: -8, headPitch: -14, squash: 0.20, root: [0, 0.11, 0], ribbonLag: 1.0 }, 'snap'),
      key(0.76, { wingL: 56, wingR: 56, jaw: 0.35, tail: 10 }, { lean: 2, squash: -0.08, root: [0, 0.02, 0], ribbonLag: 0.3 }, 'smooth'),
      key(0.94, { wingL: 82, wingR: 82, jaw: 0.8, tail: -16 }, { lean: -6, headPitch: -12, squash: 0.18, root: [0, 0.09, 0], ribbonLag: 0.95 }, 'snap'),
      key(1.24, { wingL: -8, wingR: -8, tail: 6 }, { squash: -0.09, root: [0, -0.03, 0], ribbonLag: -0.25 }, 'overshoot'),
    ]),
    attack('golden_dive', 'Crowned dive', 1.35, [
      key(0.20, { wingL: -20, wingR: -20, tail: 22 }, { lean: 12, squash: -0.20, root: [0, -0.07, -0.03], ribbonLag: -0.5 }, 'anticipation'),
      key(0.40, { wingL: 76, wingR: 76, tail: 18 }, { lean: -12, headPitch: -16, squash: 0.22, root: [0, 0.20, -0.02], ribbonLag: 0.85 }, 'snap'),
      key(0.62, { wingL: -38, wingR: -38, jaw: 0.45, tail: -22 }, { lean: 28, headPitch: 24, squash: 0.16, roll: -8, root: [0, 0.06, 0.20], ribbonLag: 1.0 }, 'snap'),
      key(0.84, { wingL: 44, wingR: 44, tail: -18 }, { lean: 10, squash: -0.18, roll: 4, root: [0, -0.04, 0.08], ribbonLag: 0.5 }, 'smooth'),
      key(1.08, { wingL: 8, wingR: 8, tail: 4 }, { lean: -3, squash: 0.05, ribbonLag: -0.15 }, 'overshoot'),
    ]),
  ];
  if (phase === 2) return [
    // Keep t=0 (flame 0.2) and t=0.45 (flame 0.8) exact so v4 pinned hash & midpoint test stay green!
    { id: 'idle', name: 'Living blackflame', duration: 1.8, loop: true, keys: [
      key(0, { flame: 0.2 }),
      key(0.45, { flame: 0.8, wingL: 8, wingR: 4, tail: 4 }, { headPitch: -3, headYaw: -8, twist: -4, squash: 0.035, ribbonLag: 0.3 }),
      key(0.9, { flame: 0.35, wingL: 3, wingR: 7 }, { squash: -0.03, ribbonLag: -0.1 }),
      key(1.35, { flame: 1, wingL: 7, wingR: 3, tail: -4 }, { headPitch: 2, headYaw: 9, twist: 4, squash: 0.04, ribbonLag: 0.45 }),
      key(1.8, { flame: 0.2 }),
    ], notes: 'Visible jet-black flames curl and swell while the phoenix breathes and stalks.' },
    { id: 'black_flame_loop', name: 'Black flames (continuous)', duration: 1.4, loop: true, keys: [
      key(0, { flame: 0.12 }), key(0.2, { flame: 0.92 }), key(0.4, { flame: 0.28 }),
      key(0.62, { flame: 1 }), key(0.85, { flame: 0.2 }), key(1.1, { flame: 0.82 }), key(1.4, { flame: 0.12 }),
    ], notes: 'Continuous fire-only preview: hooked black flame meshes curl, twist and stretch independently while the yellow body remains still.' },
    attack('phoenix_teleport', 'Ashen folding / reappearance', 1.35, [
      key(0.28, { wingL: -44, wingR: -44, reach: 0.85, flame: 0.08, tail: 22 }, { lean: 18, twist: -22, squash: -0.22, root: [0, -0.08, 0], ribbonLag: -0.5 }, 'anticipation'),
      key(0.54, { wingL: 86, wingR: 86, flame: 1, jaw: 0.75, tail: -20 }, { lean: -12, headPitch: -16, twist: 18, squash: 0.24, root: [0, 0.18, 0], ribbonLag: 1.0 }, 'snap'),
      key(0.84, { wingL: 44, wingR: 34, flame: 0.75, tail: -6 }, { twist: 6, squash: -0.10, root: [0, -0.02, 0], ribbonLag: 0.4 }, 'smooth'),
      key(1.08, { wingL: -6, wingR: -6, flame: 0.3 }, { squash: 0.04, ribbonLag: -0.15 }, 'overshoot'),
    ]),
    attack('phoenix_scream', 'Blackflame scream', 1.5, [
      key(0.26, { wingL: 20, wingR: 20, flame: 0.35, tail: 16 }, { headPitch: 12, lean: 10, squash: -0.16, root: [0, -0.05, 0], ribbonLag: -0.4 }, 'anticipation'),
      key(0.50, { wingL: 78, wingR: 68, jaw: 1, flame: 1, headRoll: -8, tail: -16 }, { headPitch: -24, lean: -10, twist: -10, squash: 0.18, root: [0, 0.06, 0], ribbonLag: 1.0 }, 'snap'),
      key(0.70, { wingL: 64, wingR: 80, jaw: 0.95, flame: 0.6, headRoll: 8, tail: -10 }, { headPitch: -18, lean: -8, twist: 12, squash: 0.12, root: [0, 0.04, 0], ribbonLag: 0.8 }, 'smooth'),
      key(0.92, { wingL: 80, wingR: 66, jaw: 1, flame: 1, headRoll: -6, tail: -18 }, { headPitch: -22, lean: -10, twist: -8, squash: 0.18, root: [0, 0.06, 0], ribbonLag: 1.0 }, 'snap'),
      key(1.22, { wingL: -5, wingR: -5, flame: 0.3 }, { squash: -0.08, ribbonLag: -0.2 }, 'overshoot'),
    ]),
    attack('phoenix_burnt_egg', 'Cinder brood cast', 1.45, [
      key(0.30, { wingL: -22, wingR: -22, tail: 44, flame: 0.35 }, { lean: 18, headPitch: 14, squash: -0.20, root: [0, -0.06, 0], ribbonLag: -0.5 }, 'anticipation'),
      key(0.58, { wingL: 62, wingR: 62, tail: -30, jaw: 0.65, flame: 1 }, { lean: -14, headPitch: -10, squash: 0.20, root: [0, 0.12, -0.08], ribbonLag: 0.95 }, 'snap'),
      key(0.90, { wingL: 28, wingR: 28, flame: 0.65, tail: -8 }, { squash: -0.08, root: [0, -0.02, 0], ribbonLag: 0.35 }, 'smooth'),
      key(1.18, { wingL: -4, wingR: -4, flame: 0.25 }, { squash: 0.04, ribbonLag: -0.1 }, 'overshoot'),
    ]),
    attack('black_flame_burst', 'Eternal blackfire eruption', 1.6, [
      key(0.36, { wingL: -28, wingR: -28, reach: 0.6, flame: 0.05, tail: 24 }, { lean: 16, headPitch: 18, squash: -0.24, root: [0, -0.08, 0], ribbonLag: -0.6 }, 'anticipation'),
      key(0.64, { wingL: 88, wingR: 88, jaw: 1, flame: 1, tail: -24 }, { lean: -12, headPitch: -14, squash: 0.25, root: [0, 0.16, 0], ribbonLag: 1.0 }, 'snap'),
      key(1.02, { wingL: 68, wingR: 74, flame: 0.8, jaw: 0.75, tail: -14 }, { lean: -4, squash: 0.10, twist: 8, root: [0, 0.06, 0], ribbonLag: 0.75 }, 'smooth'),
      key(1.32, { wingL: -8, wingR: -8, flame: 0.3 }, { squash: -0.10, root: [0, -0.03, 0], ribbonLag: -0.2 }, 'overshoot'),
    ]),
  ];
  return [
    { id: 'idle', name: 'Unhinged twitch', duration: 1.05, loop: true, keys: [
      key(0),
      key(0.18, { headRoll: 12, wingL: 10, jaw: 0.28 }, { headPitch: -6, headYaw: -18, roll: 5, squash: 0.06, ribbonLag: 0.4 }, 'snap'),
      key(0.36, { headRoll: -14, wingR: 16, jaw: 0.1 }, { headPitch: 8, headYaw: 20, roll: -6, squash: -0.07, ribbonLag: -0.3 }, 'snap'),
      key(0.62, { headRoll: 8, wingL: -8, jaw: 0.45 }, { headPitch: -5, headYaw: -12, twist: 8, squash: 0.05, ribbonLag: 0.5 }, 'snap'),
      key(1.05),
    ], notes: 'Manic snapping head-twitches, uneven wing jerks, and jittery squash energy.' },
    attack('poltriumph_peck', 'Rabid double peck', 0.98, [
      key(0.16, { headRoll: 12, tail: 16 }, { headPitch: -20, headYaw: -12, lean: -10, squash: -0.15, root: [0, -0.04, -0.04], ribbonLag: -0.4 }, 'anticipation'),
      key(0.28, { jaw: 0.95, headRoll: -10, wingL: 24, tail: -12 }, { headPitch: 36, headYaw: 8, lean: 26, twist: 14, squash: 0.18, root: [0, 0.02, 0.16], ribbonLag: 0.9 }, 'snap'),
      key(0.44, { jaw: 0.2, headRoll: 14, tail: 12 }, { headPitch: -16, headYaw: 14, lean: -8, twist: -14, squash: -0.14, root: [0, -0.04, -0.02] }, 'anticipation'),
      key(0.56, { jaw: 1, headRoll: -12, wingR: 30, tail: -16 }, { headPitch: 38, headYaw: -10, lean: 28, twist: -16, squash: 0.20, root: [0, 0.02, 0.18], ribbonLag: 1.0 }, 'snap'),
      key(0.78, { jaw: 0.1, headRoll: 4 }, { lean: -4, squash: -0.08, ribbonLag: -0.2 }, 'overshoot'),
    ]),
    attack('poltriumph_grab', 'Crooked wing snatch', 1.35, [
      key(0.26, { wingL: 54, wingR: 32, reach: 0.1, headRoll: 16, tail: 14 }, { twist: -22, roll: 8, squash: -0.12, root: [0, -0.02, -0.04], ribbonLag: -0.4 }, 'anticipation'),
      key(0.52, { wingL: -16, wingR: -28, reach: 1, jaw: 1, headRoll: -14, tail: -16 }, { lean: 20, headPitch: 14, twist: 24, roll: -10, squash: 0.18, root: [0, 0.08, 0.17], ribbonLag: 1.0 }, 'snap'),
      key(0.82, { wingL: -22, wingR: -30, reach: 0.85, jaw: 0.55 }, { lean: 12, twist: 12, squash: -0.08, root: [0, -0.02, 0.08], ribbonLag: 0.4 }, 'smooth'),
      key(1.10, { wingL: 8, wingR: 8 }, { twist: -6, squash: 0.05, ribbonLag: -0.15 }, 'overshoot'),
    ]),
    attack('poltriumph_ricochet', 'Deranged ricochet', 1.4, [
      key(0.24, { wingL: -28, wingR: 58, headRoll: -20, tail: 22 }, { lean: 20, twist: -24, roll: -14, squash: 0.14, root: [-0.15, 0.10, 0], ribbonLag: 0.85 }, 'snap'),
      key(0.48, { wingL: 62, wingR: -24, headRoll: 20, tail: -20, jaw: 0.85 }, { lean: 18, twist: 24, roll: 18, squash: 0.16, root: [0.15, 0.07, 0.08], ribbonLag: 0.95 }, 'snap'),
      key(0.74, { wingL: -34, wingR: 52, headRoll: -18, tail: 22 }, { lean: 20, twist: -22, roll: -13, squash: 0.14, root: [-0.13, 0.09, 0.10], ribbonLag: 0.9 }, 'snap'),
      key(1.02, { wingL: 38, wingR: -12, headRoll: 12, jaw: 0.4 }, { twist: 10, roll: 8, squash: -0.12, root: [0.04, -0.03, 0.02], ribbonLag: 0.3 }, 'overshoot'),
    ]),
    attack('poltriumph_frenzy', 'Plague-comb frenzy', 1.3, [
      key(0.15, { wingL: 30, wingR: -12, headRoll: 16 }, { headPitch: -20, headYaw: -16, twist: -18, squash: -0.14, ribbonLag: -0.4 }, 'snap'),
      key(0.28, { jaw: 1, wingL: -24, wingR: 36 }, { headPitch: 34, headYaw: 14, lean: 22, twist: 18, roll: -10, squash: 0.18, root: [0, 0.03, 0.12], ribbonLag: 0.9 }, 'snap'),
      key(0.42, { headRoll: -20, wingL: 42, wingR: 18 }, { headPitch: -16, headYaw: 18, twist: -16, roll: 8, squash: -0.06, root: [0, 0.06, 0], ribbonLag: -0.3 }, 'snap'),
      key(0.56, { jaw: 1, wingR: -22, tail: 26 }, { headPitch: 36, headYaw: -14, lean: 22, twist: 20, roll: -9, squash: 0.20, root: [0, 0.08, 0.14], ribbonLag: 1.0 }, 'snap'),
      key(0.74, { headRoll: 18, wingL: -18, wingR: 40 }, { headPitch: -14, headYaw: -16, twist: -14, roll: 10, squash: -0.12, ribbonLag: 0.5 }, 'snap'),
      key(0.88, { jaw: 1, headRoll: -10 }, { headPitch: 32, lean: 20, twist: 14, squash: 0.16, root: [0, 0.02, 0.10], ribbonLag: 0.85 }, 'snap'),
      key(1.10, { jaw: 0.1, headRoll: 4 }, { lean: -4, squash: -0.09, ribbonLag: -0.2 }, 'overshoot'),
    ]),
  ];
}
