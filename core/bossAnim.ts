// Phase-specific visual attack choreography. No projectiles, damage or game state.
import { REST_POSE, REST_BOSS_POSE, type BossPose, type Pose, type ClipDoc, type PoseKey } from './anim';
export const isBossRig = (doc: { template?: { id: string; version: number } }) => doc.template?.id === 'golden_chicken' && doc.template.version >= 4;
const key = (t: number, boss: Partial<BossPose> = {}, pose: Partial<Pose> = {}): PoseKey =>
  ({ t, pose: { ...REST_POSE, ...pose, boss: { ...REST_BOSS_POSE, ...boss } } });
function attack(id: string, name: string, duration: number, keys: PoseKey[], engineState = id): ClipDoc {
  return { id, name, duration, loop: false, engineState, keys: [key(0), ...keys, key(duration)],
    notes: 'Visual attack clip with wind-up, strike and recovery. Returns to the base pose. Game combat, projectiles and collision are not implemented by this asset.' };
}
export function defaultBossClips(phase: number): ClipDoc[] {
  if (phase === 1) return [
    { id: 'idle', name: 'Regal vigil', duration: 2.4, loop: true, keys: [key(0), key(1.2, { wingL: 4, wingR: 4, tail: -3 }, { headPitch: -3, root: [0, 0.018, 0] }), key(2.4)], notes: 'Measured breathing and a proud, steady gaze.' },
    attack('golden_cluck', 'Royal decree (cluck)', 1.15, [
      key(0.3, { wingL: 12, wingR: 12, jaw: 0.15 }, { lean: -5, headPitch: -16 }),
      key(0.48, { wingL: 24, wingR: 24, jaw: 1 }, { headPitch: 8 }),
      key(0.62, { wingL: 18, wingR: 18, jaw: 0.35 }, { headPitch: -6 }),
      key(0.76, { wingL: 23, wingR: 23, jaw: 0.85 }, { headPitch: 6 }),
    ]),
    attack('golden_fire', 'Solar breath', 1.4, [
      key(0.35, { wingL: 25, wingR: 25, tail: 12 }, { lean: -8, headPitch: -22 }),
      key(0.58, { wingL: 40, wingR: 40, jaw: 1, tail: -8 }, { lean: 12, headPitch: 12, root: [0, 0.02, 0.08] }),
      key(0.94, { wingL: 32, wingR: 32, jaw: 0.8 }, { lean: 8, headPitch: 8 }),
    ]),
    attack('golden_electric', 'Heavenly thunder', 1.55, [
      key(0.35, { wingL: 42, wingR: 42, tail: 18 }, { headPitch: -10 }),
      key(0.65, { wingL: 78, wingR: 78, jaw: 0.7, tail: -12 }, { lean: -4, root: [0, 0.06, 0] }),
      key(0.82, { wingL: 60, wingR: 60, jaw: 0.3, tail: 8 }),
      key(0.94, { wingL: 76, wingR: 76, jaw: 0.65, tail: -10 }),
    ]),
    attack('golden_dive', 'Crowned dive', 1.3, [
      key(0.28, { wingL: 65, wingR: 65, tail: 20 }, { lean: -8, headPitch: -12, root: [0, 0.17, 0] }),
      key(0.55, { wingL: -32, wingR: -32, jaw: 0.3 }, { lean: 25, headPitch: 25, root: [0, 0.08, 0.18] }),
      key(0.82, { wingL: 34, wingR: 34, tail: -15 }, { lean: 8, root: [0, 0.02, 0.07] }),
    ]),
  ];
  if (phase === 2) return [
    { id: 'idle', name: 'Living blackflame', duration: 1.8, loop: true, keys: [
      key(0, { flame: 0.2 }), key(0.45, { flame: 0.8, wingL: 8, wingR: 4, tail: 4 }, { headPitch: -3 }),
      key(0.9, { flame: 0.35, wingL: 3, wingR: 7 }), key(1.35, { flame: 1, wingL: 7, wingR: 3, tail: -4 }, { headPitch: 2 }), key(1.8, { flame: 0.2 }),
    ], notes: 'The visible flame meshes continuously curl and swell; no particle system is required.' },
    { id: 'black_flame_loop', name: 'Black flames (continuous)', duration: 1.4, loop: true, keys: [
      key(0, { flame: 0.12 }), key(0.2, { flame: 0.92 }), key(0.4, { flame: 0.28 }),
      key(0.62, { flame: 1 }), key(0.85, { flame: 0.2 }), key(1.1, { flame: 0.82 }), key(1.4, { flame: 0.12 }),
    ], notes: 'Continuous fire-only preview: hooked black flame meshes curl, twist and stretch independently while the yellow body remains still.' },
    attack('phoenix_teleport', 'Ashen folding / reappearance', 1.3, [
      key(0.3, { wingL: -38, wingR: -38, reach: 0.8, flame: 0.1 }, { lean: 15, root: [0, -0.06, 0] }),
      key(0.58, { wingL: 80, wingR: 80, flame: 1, jaw: 0.6 }, { lean: -10, headPitch: -12, root: [0, 0.15, 0] }),
      key(0.85, { wingL: 40, wingR: 30, flame: 0.7 }),
    ]),
    attack('phoenix_scream', 'Blackflame scream', 1.5, [
      key(0.3, { wingL: 25, wingR: 25, flame: 0.4 }, { headPitch: -18, lean: -6 }),
      key(0.55, { wingL: 72, wingR: 64, jaw: 1, flame: 1, headRoll: -5 }, { headPitch: -22 }),
      key(0.72, { wingL: 62, wingR: 74, jaw: 0.9, flame: 0.55, headRoll: 5 }, { headPitch: -16 }),
      key(0.9, { wingL: 74, wingR: 62, jaw: 1, flame: 1, headRoll: -4 }, { headPitch: -20 }),
    ]),
    attack('phoenix_burnt_egg', 'Cinder brood cast', 1.45, [
      key(0.32, { wingL: -15, wingR: -15, tail: 40, flame: 0.4 }, { lean: 15, headPitch: 12, root: [0, -0.04, 0] }),
      key(0.64, { wingL: 55, wingR: 55, tail: -25, jaw: 0.5, flame: 1 }, { lean: -12, root: [0, 0.1, -0.08] }),
      key(0.9, { wingL: 25, wingR: 25, flame: 0.65 }),
    ]),
    attack('black_flame_burst', 'Eternal blackfire eruption', 1.6, [
      key(0.4, { wingL: -20, wingR: -20, reach: 0.5, flame: 0.05 }, { lean: 14, headPitch: 16 }),
      key(0.7, { wingL: 85, wingR: 85, jaw: 1, flame: 1, tail: -20 }, { lean: -8, headPitch: -10, root: [0, 0.12, 0] }),
      key(1.05, { wingL: 65, wingR: 70, flame: 0.75, jaw: 0.7 }),
    ]),
  ];
  return [
    { id: 'idle', name: 'Unhinged twitch', duration: 1.05, loop: true, keys: [
      key(0), key(0.2, { headRoll: 8, wingL: 7, jaw: 0.25 }, { headPitch: -5 }),
      key(0.35, { headRoll: -10, wingR: 12 }, { headPitch: 6 }),
      key(0.6, { headRoll: 5, wingL: -6, jaw: 0.4 }, { headPitch: -4 }), key(1.05),
    ] },
    attack('poltriumph_peck', 'Rabid double peck', 0.95, [
      key(0.18, { headRoll: 9 }, { headPitch: -18, lean: -6 }),
      key(0.3, { jaw: 0.9, headRoll: -8, wingL: 18 }, { headPitch: 34, lean: 22, root: [0, 0, 0.14] }),
      key(0.44, { jaw: 0.2, headRoll: 12 }, { headPitch: -12 }),
      key(0.57, { jaw: 1, headRoll: -10, wingR: 25 }, { headPitch: 36, lean: 24, root: [0, 0, 0.16] }),
    ]),
    attack('poltriumph_grab', 'Crooked wing snatch', 1.35, [
      key(0.28, { wingL: 45, wingR: 25, reach: 0.1, headRoll: 12 }),
      key(0.56, { wingL: -12, wingR: -25, reach: 1, jaw: 1, headRoll: -10 }, { lean: 20, headPitch: 12, root: [0, 0, 0.15] }),
      key(0.83, { wingL: -20, wingR: -28, reach: 0.85, jaw: 0.5 }, { lean: 10 }),
    ]),
    attack('poltriumph_ricochet', 'Deranged ricochet', 1.4, [
      key(0.25, { wingL: -25, wingR: 50, headRoll: -18, tail: 20 }, { lean: 20, root: [-0.14, 0.04, 0] }),
      key(0.5, { wingL: 55, wingR: -20, headRoll: 18, tail: -18, jaw: 0.8 }, { lean: 16, root: [0.14, 0.06, 0.08] }),
      key(0.76, { wingL: -30, wingR: 45, headRoll: -16, tail: 20 }, { lean: 23, root: [-0.12, 0.02, 0.1] }),
      key(1, { wingL: 35, wingR: -10, headRoll: 12, jaw: 0.4 }),
    ]),
    attack('poltriumph_frenzy', 'Plague-comb frenzy', 1.3, [
      key(0.16, { wingL: 25, wingR: -10, headRoll: 12 }, { headPitch: -18 }),
      key(0.3, { jaw: 1, wingL: -20, wingR: 30 }, { headPitch: 32, lean: 20 }),
      key(0.43, { headRoll: -18, wingL: 35 }, { headPitch: -14 }),
      key(0.57, { jaw: 1, wingR: -25, tail: 24 }, { headPitch: 34, lean: 23 }),
      key(0.74, { headRoll: 15, wingL: -15, wingR: 35 }, { headPitch: -12 }),
      key(0.88, { jaw: 1, headRoll: -8 }, { headPitch: 30, lean: 18 }),
    ]),
  ];
}
