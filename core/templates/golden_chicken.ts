// Mythic Golden Chicken (v6): one shared template, three distinct phase identities.
// Stable part ids remain override contracts. v1-v3 resolve through the frozen
// pre-mythic builder; v4-v5 resolve through the frozen mythic v4/v5 branch so
// all historical verified geometry hashes remain bit-identical.
// v6 overhaul: notched multi-feather wings, feathered raptor thighs + 4-talon
// dewclaw feet, sculpted neck hackle collar, radiant spiked solar aureole (P1),
// razor-forked jet-black flames on bright yellow plumage (P2), and jagged torn
// plague wings & comb on toxic green Poltriumph (P3) — all <= 1,200 vertices.
import type { Vec2, IndexedMesh } from '../geom';
import { polygon, tube, appendMesh, emptyMesh } from '../geom';
import { sculptedAvianBody, sculptedAvianBodyHigh, sculptedAvianBodyUltra, sculptedAvianBodyConsole, sculptedBossWing, sculptedBossWingHigh, sculptedBossWingUltra, sculptedBossWingConsole, sculptedBossTail, sculptedBossTailHigh, sculptedBossTailUltra, sculptedBossTailConsole, sculpted3DFlame, sculpted3DFlameHigh, sculptedHairLock } from '../sculpt';
import type { PartDoc } from '../doc';
import { P, T, mat, type Template, type TemplatePreset } from './types';
import { goldenChickenV3 } from './golden_chicken_v3';
import { poseBoss } from '../bossRig';

const flameOutline: Vec2[] = [[-0.16, 0], [0.15, 0.02], [0.24, 0.37], [0.07, 0.24], [0.12, 0.83], [-0.19, 0.32]];
const curlingFlameOutline: Vec2[] = [[-0.16, 0], [0.15, 0.02], [0.25, 0.3], [0.09, 0.23], [0.12, 0.72], [-0.09, 0.87], [-0.035, 0.48], [-0.19, 0.28]];
const razorFlameOutline: Vec2[] = [[-0.17, 0], [0.16, 0.02], [0.28, 0.34], [0.10, 0.24], [0.16, 0.78], [-0.08, 0.94], [-0.02, 0.50], [-0.22, 0.30]];
const featherOutline: Vec2[] = [[-0.12, 0], [0.13, 0.04], [0.17, 0.4], [0.03, 0.3], [-0.04, 0.68], [-0.14, 0.2]];
const faceIds = new Set(['head', 'crest', 'crest_side', 'beak_upper', 'beak_lower', 'wattle', 'eye', 'iris', 'shine', 'brow', 'eye_r', 'iris_r', 'brow_r', 'maw']);

export const goldenChicken: Template = {
  ...goldenChickenV3,
  version: 12,
  name: 'Golden Chicken (mythic phases)',
  description: 'AAA mythic boss phases (v7: baked AO/gradient shading, metallic filigree & glass gem PBR, notched wings, raptor talons, Spyro-tier rig).',
  defaults: { ...goldenChickenV3.defaults, bodyWidth: 0.95, bodyHeight: 1.08, chestPuff: 0.8, headSize: 0.95,
    crestHeight: 1.3, wingSize: 1.1, wingLift: 0.2, tailHeight: 1.25, tailSpread: 1.05, eyeSize: 1,
    fierceness: 0.45, haloSize: 1.15 },
  params: goldenChickenV3.params.map(s => s.key === 'phase' ? { ...s, label: 'Phase (1 regal / 2 blackflame / 3 deranged)' } : s),
  presets: mythicPresets(),
  materials: () => ({
    ...goldenChickenV3.materials(),
    flame: mat('flame', 'Jet-black supernatural flame', [0.002, 0.002, 0.003], { roughness: 1, metalness: 0 }),
    trim: mat('trim', 'Royal gold filigree', [1, 0.78, 0.24], { roughness: 0.22, metalness: 0.65, texture: 'metal' }),
  }),
  build: p => {
    const ver = p.__templateVersion ?? 12;
    if (ver < 4) return goldenChickenV3.build(p);
    if (ver < 6) return buildV4V5(p, ver);
    return buildV6(p, ver);
  },
};

function buildV4V5(p: Record<string, any>, ver: number): PartDoc[] {
  const phase = Math.round(p.phase ?? 1), regal = phase === 1, black = phase === 2, wild = phase === 3;
  const d = p.detail ?? 1, res = (n: number) => Math.max(3, Math.round(n * d));
  const bw = p.bodyWidth, bh = p.bodyHeight, hs = p.headSize, hipY = 0.78 * p.legLength;
  const bodyY = hipY + 0.55 * bh, bodyRy = 0.68 * bh, hr = 0.4 * hs;
  const headY = bodyY + bodyRy * 0.95 + hr * 0.55 + (regal ? 0.12 : wild ? -0.09 : 0.04);
  const hz = wild ? 0.62 : regal ? 0.32 : 0.4, front = hz + hr;
  const eyeZ = hz + hr * 0.9;
  const parts: PartDoc[] = [
    P('body', 'Mythic rooster body', 'blob', { rx: 0.78 * bw, ry: bodyRy, rz: 0.83, lat: res(4), lon: res(8), e1: 0.95 }, T([0, bodyY, -0.08], [regal ? -5 : wild ? -28 : -14, 0, 0]), 'gold', { role: 'body', smoothAngle: 80 }),
    P('belly', 'Layered breast plumage', 'blob', { rx: 0.57 * bw, ry: 0.49 * bh, rz: 0.35 + 0.18 * p.chestPuff, lat: res(4), lon: res(6) }, T([0, bodyY + 0.13, 0.39], [-12, 0, 0]), 'goldLight', { role: 'belly', smoothAngle: 80 }),
    P('head', 'Rooster head', 'blob', { rx: hr, ry: hr * 1.02, rz: hr, lat: res(4), lon: res(8) }, T([0, headY, hz]), 'gold', { role: 'head', smoothAngle: 80 }),
    P('crest', regal ? 'Solar crown crest' : wild ? 'Broken jagged comb' : 'Blackflame crown', 'extrude',
      { outline: crestOutline(p.crestHeight, wild), depth: 0.08 }, T([0, headY + hr * 0.7, hz - 0.04], [0, -90, 0], [hs, hs, hs]),
      black ? 'flame' : regal ? 'trim' : 'crest', { role: 'crest' }),
    P('crest_side', regal ? 'Crown side points' : 'Swept crest points', 'plate', { outline: featherOutline },
      T([0.15 * hs, headY + hr * 0.65, hz], [0, 10, regal ? -20 : wild ? -48 : -35], [0.85 * hs, 0.85 * hs * p.crestHeight, 1]),
      black ? 'flame' : 'crest', { mirror: true, role: 'crest' }),
    P('beak_upper', 'Hooked upper beak', 'tube', { path: [[0, 0, 0], [0, -0.015, 0.22 * p.beakLength], [0, -0.13, 0.39 * p.beakLength]], radii: [0.13 * hs, 0.075 * hs, 0], sides: 4, flatten: 0.7, capEnd: false }, T([0, headY - 0.04 * hs, front - 0.08]), 'beak', { role: 'beak' }),
    P('beak_lower', wild ? 'Unhinged lower beak' : 'Lower beak', 'tube', { path: [[0, 0, 0], [0, wild ? -0.12 : -0.035, 0.24 * p.beakLength]], radii: [0.09 * hs, 0], sides: 4, flatten: 0.6, capEnd: false }, T([0, headY - (wild ? 0.29 : regal ? 0.135 : 0.17) * hs, front - 0.1]), 'beak', { role: 'beak' }),
    P('wattle', 'Tapered crimson wattle', 'tube', { path: [[0, 0.08, 0], [0, 0, 0.015], [0, -0.13, 0.02]], radii: [0.025 * hs, 0.06 * hs, 0], sides: 4, capStart: false, capEnd: false }, T([0, headY - 0.3 * hs, front - 0.12]), 'crest', { role: 'face', smoothAngle: 70 }),
    P('eye', wild ? 'Bulging left eye' : 'Sovereign eye', 'plate', { outline: wild ? polygon(8, 0.16 * p.eyeSize, 0.17 * p.eyeSize) : eyeOutline(p.eyeSize, regal) },
      T([wild ? -0.19 * hs : 0.19 * hs, headY + (wild ? 0.08 : 0.11) * hs, eyeZ], [0, wild ? -20 : 20, wild ? -9 : 0], [hs, hs, hs]), 'eyeWhite', { role: 'eye', mirror: !wild }),
    P('iris', wild ? 'Pinpoint left pupil' : 'Slit iris', 'plate', { outline: polygon(4, wild ? 0.022 : 0.029 * p.eyeSize, wild ? 0.027 : 0.047 * p.eyeSize) },
      T([wild ? -0.17 * hs : 0.215 * hs, headY + (wild ? 0.045 : 0.105) * hs, eyeZ + 0.015], [0, wild ? -20 : 20, 0], [hs, hs, hs]), 'iris', { role: 'eye', mirror: !wild }),
    P('shine', 'Eye catchlight', 'plate', { outline: polygon(3, 0.012, 0.017) }, T([0.203 * hs, headY + 0.125 * hs, eyeZ + 0.025], [0, 20, 0]), 'shine', { role: 'eye', mirror: true, hidden: wild }),
    P('brow', 'Crested eyebrow', 'plate', { outline: [[-0.13, 0], [0.12, -0.015], [0.14, 0.025], [-0.11, 0.05]] },
      T([wild ? -0.2 * hs : 0.19 * hs, headY + (wild ? 0.32 : 0.23) * hs, eyeZ - 0.012], [0, wild ? -20 : 20, regal ? -6 : wild ? 26 : -22], [hs, hs, hs]), 'brow', { role: 'eye', mirror: !wild }),
    P('wing', wild ? 'Raised ragged wing' : 'Swept royal wing', 'extrude', { outline: wingOutline(wild), depth: 0.075 },
      T([0.73 * bw, bodyY + (wild ? 0.17 : 0.08), -0.08], [-15 * p.wingLift, -75 + 22 * p.wingLift, wild ? -52 : -12 - 12 * p.wingLift], [p.wingSize, p.wingSize, 1]),
      'goldDeep', { mirror: !wild, role: 'wing' }),
    P('tail', 'Long sickle feather fan', 'extrude', { outline: tailOutline(p.tailSpread, wild), depth: 0.06 },
      T([0, bodyY + 0.17, -0.7], [regal ? -25 : -12, 0, wild ? 18 : 0], [1, 1.25 * p.tailHeight, 1]), 'goldDeep', { role: 'tail' }),
    P('leg', 'Sculpted shins', 'tube', { path: [[0.3, hipY + 0.1, -0.04], [0.34, hipY * 0.5, 0.06], [0.32, 0.065, 0.06]], radii: [0.085, 0.06, 0.055], sides: 4, capStart: false, capEnd: false }, T(), 'leg', { mirror: true, role: 'leg', smoothAngle: 65 }),
    P('foot', 'Three tapered talons', 'custom', talons(), T([0.32, 0, 0.06]), 'leg', { mirror: true, role: 'foot' }),
  ];
  if (regal) {
    if (p.halo >= 0.5) parts.push(P('halo', 'Open solar aureole', 'custom', aureole(0.56 * p.haloSize), T([0, headY + 0.22, hz - hr - 0.13]), 'halo', { role: 'halo' }));
    for (let i = 0; i < 3; i++) parts.push(P('royal_mantle_' + i, 'Royal neck feather ' + (i + 1), 'plate',
      { outline: [[-0.1, 0.14], [0.12, 0.1], [0.08, -0.09], [0, -0.3], [-0.08, -0.12]] },
      T([0.25 + i * 0.13, headY - hr * 0.82 - i * 0.12, 0.51 - i * 0.045], [-16, 22, -18 - i * 12]),
      i % 2 ? 'trim' : 'crest', { mirror: true, role: 'mantle' }));
    parts.push(P('royal_gem', 'Ruby breast seal', 'plate', { outline: polygon(4, 0.08, 0.11) }, T([0, bodyY + 0.2, 0.91]), 'crest', { role: 'ornament' }));
  }
  if (black) {
    const anchors = [
      [0.35, bodyY + 0.43, 0.5, -24, 1.15, 14],
      [0.67 * bw, bodyY + 0.13, 0.19, -39, 1.25, 35],
      [0.77 * bw, bodyY - 0.13, -0.15, -48, 1.1, 70],
      [0.43, bodyY + 0.3, -0.58, -12, 1.38, -30],
      [0.2, headY + 0.13, hz - 0.1, -18, 0.85, 35],
      [0.21, bodyY - 0.2, 0.75, 12, 0.9, 0],
    ];
    for (const [i, a] of anchors.entries()) parts.push(P('black_flame_' + i, 'Blackflame tongue ' + (i + 1), 'plate',
      { outline: i < 4 ? curlingFlameOutline : flameOutline }, T([a[0], a[1], a[2]], [-8, a[5], a[3]], [0.9, a[4], 1]), 'flame', { role: 'flame', mirror: true }));
    parts.push(
      P('armor_chest', 'Charred breast scales', 'plate', { outline: [[-0.28, 0.14], [0.28, 0.14], [0.18, -0.22], [0, -0.31], [-0.18, -0.22]] }, T([0, bodyY + 0.06, 0.88], [-12, 0, 0]), 'goldDeep', { role: 'armor' }),
      P('armor_shoulder', 'Burned shoulder feathers', 'plate', { outline: [[-0.2, -0.06], [0.18, -0.08], [0.28, 0.12], [0, 0.26], [-0.22, 0.12]] }, T([0.69 * bw, bodyY + 0.32, 0.21], [0, 25, -20]), 'flame', { role: 'armor', mirror: true }),
      P('battle_scar', 'Ashen eye scar', 'plate', { outline: [[-0.025, -0.1], [0.02, -0.08], [0.04, 0.12]] }, T([0.23 * hs, headY + 0.04, eyeZ + 0.025], [0, 20, 0]), 'flame', { role: 'scar' }),
    );
  }
  if (wild) {
    parts.push(
      P('eye_r', 'Uneven right eye', 'plate', { outline: polygon(7, 0.13 * p.eyeSize, 0.12 * p.eyeSize) }, T([0.205 * hs, headY + 0.16 * hs, eyeZ + 0.01], [0, 20, 14], [hs, hs, hs]), 'eyeWhite', { role: 'eye' }),
      P('iris_r', 'Off-center right pupil', 'plate', { outline: polygon(4, 0.018, 0.024) }, T([0.23 * hs, headY + 0.185 * hs, eyeZ + 0.025], [0, 20, 0], [hs, hs, hs]), 'iris', { role: 'eye' }),
      P('brow_r', 'Lowered right eyebrow', 'plate', { outline: [[-0.12, 0], [0.13, -0.02], [0.13, 0.025], [-0.1, 0.055]] }, T([0.21 * hs, headY + 0.28 * hs, eyeZ + 0.015], [0, 20, -27], [hs, hs, hs]), 'brow', { role: 'eye' }),
      P('maw', 'Open black maw', 'plate', { outline: [[-0.11, 0.08], [0.11, 0.08], [0.09, -0.13], [0, -0.2], [-0.09, -0.13]] }, T([0, headY - 0.16 * hs, front - 0.045]), 'flame', { role: 'mouth' }),
      P('wing_r', 'Drooping torn wing', 'extrude', { outline: wingOutline(true), depth: 0.07 }, T([-0.74 * bw, bodyY - 0.05, -0.08], [18, 68, 20], [p.wingSize * 0.8, p.wingSize * 0.8, 1]), 'goldDeep', { role: 'wing' }),
    );
    for (let i = 0; i < 3; i++) parts.push(P('flame_vane_' + i, 'Ragged plague feather ' + (i + 1), 'plate',
      { outline: featherOutline }, T([0.35 + i * 0.16, headY - hr * 0.8 - i * 0.18, 0.3 - i * 0.08], [-12, 20, -58 - i * 9], [0.75, 0.85, 1]),
      i % 2 ? 'crest' : 'goldDeep', { role: 'feather', mirror: true }));
    tiltHead(parts, headY, -12);
  }
  return poseBoss(parts, p.__pose, bodyY, headY, hz, ver);
}

/** v6 High-Detail Mythic Boss Builder (<= 1,200 engine vertices per phase, static & animated). */
function buildV6(p: Record<string, any>, ver: number): PartDoc[] {
  const phase = Math.round(p.phase ?? 1), regal = phase === 1, black = phase === 2, wild = phase === 3;
  const d = p.detail ?? 1, res = (n: number) => Math.max(3, Math.round(n * d));
  const bw = p.bodyWidth, bh = p.bodyHeight, hs = p.headSize, hipY = 0.78 * p.legLength;
  const bodyY = hipY + 0.55 * bh, bodyRy = 0.68 * bh, hr = 0.4 * hs;
  const headY = bodyY + bodyRy * 0.95 + hr * 0.55 + (regal ? 0.12 : wild ? -0.09 : 0.04);
  const hz = wild ? 0.62 : regal ? 0.32 : 0.4, front = hz + hr;
  const eyeZ = hz + hr * 0.9;

  const parts: PartDoc[] = [
    // Optimized smooth body/belly/head frees ~108 verts for notched wings, hackle ruff, radiant halo & 4-talon feet
    ver >= 8
      ? P('body', 'Mythic rooster body', 'custom', ver >= 12 ? sculptedAvianBodyConsole(bw, bh, p.chestPuff, res(28)) : ver >= 11 ? sculptedAvianBodyUltra(bw, bh, p.chestPuff, res(20)) : ver >= 9 ? sculptedAvianBodyHigh(bw, bh, p.chestPuff, res(14)) : sculptedAvianBody(bw, bh, p.chestPuff, res(6)), T([0, bodyY, -0.08], [regal ? -5 : wild ? -28 : -14, 0, 0]), 'gold', { role: 'body', smoothAngle: 80 })
      : P('body', 'Mythic rooster body', 'blob', { rx: 0.78 * bw, ry: bodyRy, rz: 0.83, lat: res(4), lon: res(7), e1: 0.92 }, T([0, bodyY, -0.08], [regal ? -5 : wild ? -28 : -14, 0, 0]), 'gold', { role: 'body', smoothAngle: 80 }),
    P('belly', 'Layered breast plumage', 'blob', { rx: 0.58 * bw, ry: 0.50 * bh, rz: 0.36 + 0.18 * p.chestPuff, lat: res(ver >= 12 ? 14 : ver >= 11 ? 10 : ver >= 9 ? 7 : 3), lon: res(ver >= 12 ? 24 : ver >= 11 ? 18 : ver >= 9 ? 12 : 6) }, T([0, bodyY + 0.13, 0.39], [-12, 0, 0]), 'goldLight', { role: 'belly', smoothAngle: 80 }),
    P('neck_ruff', 'Sculpted neck hackle collar', 'lathe', { profile: [[0.46 * bw, -0.06], [0.28 * hs, 0.22]], segments: res(ver >= 12 ? 24 : ver >= 11 ? 18 : ver >= 9 ? 14 : 6), sx: 1.05, sz: 0.95 }, T([0, bodyY + bodyRy * 0.72, hz * 0.58], [regal ? 10 : wild ? 26 : 16, 0, 0]), regal ? 'goldLight' : black ? 'goldDeep' : 'goldLight', { role: 'mantle', smoothAngle: 50 }),
    P('head', 'Rooster head', 'blob', { rx: hr, ry: hr * 1.02, rz: hr, lat: res(ver >= 12 ? 14 : ver >= 11 ? 10 : ver >= 9 ? 7 : 4), lon: res(ver >= 12 ? 24 : ver >= 11 ? 18 : ver >= 9 ? 14 : 7) }, T([0, headY, hz]), 'gold', { role: 'head', smoothAngle: 80 }),
    P('crest', regal ? 'Solar crown crest' : wild ? 'Broken jagged comb' : 'Blackflame crown', 'extrude',
      { outline: crestOutline(p.crestHeight, wild), depth: 0.085 }, T([0, headY + hr * 0.7, hz - 0.04], [0, -90, 0], [hs, hs, hs]),
      black ? 'flame' : regal ? 'trim' : 'crest', { role: 'crest' }),
    P('crest_side', regal ? 'Crown side points' : 'Swept crest points', 'plate', { outline: featherOutline },
      T([0.15 * hs, headY + hr * 0.65, hz], [0, 10, regal ? -20 : wild ? -48 : -35], [0.88 * hs, 0.88 * hs * p.crestHeight, 1]),
      black ? 'flame' : 'crest', { mirror: true, role: 'crest' }),
    // Sharp ridge-crested raptor beak (3-sided tapered tube -> predatory ridge + saves 12v)
    P('beak_upper', 'Hooked upper beak', 'tube', { path: [[0, 0, 0], [0, -0.015, 0.22 * p.beakLength], [0, -0.14, 0.41 * p.beakLength]], radii: [0.135 * hs, 0.075 * hs, 0], sides: ver >= 12 ? 14 : ver >= 11 ? 10 : ver >= 9 ? 7 : 3, flatten: 0.75, capEnd: false }, T([0, headY - 0.04 * hs, front - 0.08]), 'beak', { role: 'beak' }),
    P('beak_lower', wild ? 'Unhinged lower beak' : 'Lower beak', 'tube', { path: [[0, 0, 0], [0, wild ? -0.12 : -0.035, 0.25 * p.beakLength]], radii: [0.09 * hs, 0], sides: ver >= 12 ? 12 : ver >= 11 ? 9 : ver >= 9 ? 6 : 3, flatten: 0.65, capEnd: false }, T([0, headY - (wild ? 0.29 : regal ? 0.135 : 0.17) * hs, front - 0.1]), 'beak', { role: 'beak' }),
    P('wattle', 'Tapered crimson wattle', 'tube', { path: [[0, 0.08, 0], [0, 0, 0.015], [0, -0.14, 0.02]], radii: [0.025 * hs, 0.062 * hs, 0], sides: ver >= 12 ? 14 : ver >= 11 ? 10 : ver >= 9 ? 7 : 3, capStart: false, capEnd: false }, T([0, headY - 0.3 * hs, front - 0.12]), 'crest', { role: 'face', smoothAngle: 70 }),
    P('eye', wild ? 'Bulging left eye' : 'Sovereign eye', 'plate', { outline: wild ? polygon(8, 0.16 * p.eyeSize, 0.17 * p.eyeSize) : eyeOutline(p.eyeSize, regal) },
      T([wild ? -0.19 * hs : 0.19 * hs, headY + (wild ? 0.08 : 0.11) * hs, eyeZ], [0, wild ? -20 : 20, wild ? -9 : 0], [hs, hs, hs]), 'eyeWhite', { role: 'eye', mirror: !wild }),
    P('iris', wild ? 'Pinpoint left pupil' : 'Slit iris', 'plate', { outline: polygon(4, wild ? 0.022 : 0.029 * p.eyeSize, wild ? 0.027 : 0.047 * p.eyeSize) },
      T([wild ? -0.17 * hs : 0.215 * hs, headY + (wild ? 0.045 : 0.105) * hs, eyeZ + 0.015], [0, wild ? -20 : 20, 0], [hs, hs, hs]), 'iris', { role: 'eye', mirror: !wild }),
    P('shine', 'Eye catchlight', 'plate', { outline: polygon(3, 0.013, 0.018) }, T([0.203 * hs, headY + 0.125 * hs, eyeZ + 0.025], [0, 20, 0]), 'shine', { role: 'eye', mirror: true, hidden: wild }),
    P('brow', 'Crested eyebrow', 'plate', { outline: [[-0.135, 0], [0.125, -0.015], [0.145, 0.028], [-0.115, 0.055]] },
      T([wild ? -0.2 * hs : 0.19 * hs, headY + (wild ? 0.32 : 0.23) * hs, eyeZ - 0.012], [0, wild ? -20 : 20, regal ? -6 : wild ? 26 : -22], [hs, hs, hs]), 'brow', { role: 'eye', mirror: !wild }),
    // Notched fanned primary-feather wing silhouette
    ver >= 8
      ? P('wing', wild ? 'Raised ragged wing' : 'Swept royal wing', 'custom', ver >= 12 ? sculptedBossWingConsole(wild) : ver >= 11 ? sculptedBossWingUltra(wild) : ver >= 9 ? sculptedBossWingHigh(wild) : sculptedBossWing(wild),
          T([0.73 * bw, bodyY + (wild ? 0.17 : 0.08), -0.08], [-15 * p.wingLift, -75 + 22 * p.wingLift, wild ? -52 : -12 - 12 * p.wingLift], [p.wingSize, p.wingSize, 1]),
          'goldDeep', { mirror: !wild, role: 'wing', smoothAngle: 55 })
      : P('wing', wild ? 'Raised ragged wing' : 'Swept royal wing', 'extrude', { outline: wingOutlineV6(wild), depth: 0.075 },
          T([0.73 * bw, bodyY + (wild ? 0.17 : 0.08), -0.08], [-15 * p.wingLift, -75 + 22 * p.wingLift, wild ? -52 : -12 - 12 * p.wingLift], [p.wingSize, p.wingSize, 1]),
          'goldDeep', { mirror: !wild, role: 'wing' }),
    ver >= 8
      ? P('tail', 'Long sickle feather fan', 'custom', ver >= 12 ? sculptedBossTailConsole(p.tailSpread, wild) : ver >= 11 ? sculptedBossTailUltra(p.tailSpread, wild) : ver >= 9 ? sculptedBossTailHigh(p.tailSpread, wild) : sculptedBossTail(p.tailSpread, wild),
          T([0, bodyY + 0.17, -0.66], [regal ? -20 : -10, 0, wild ? 16 : 0], [1, 1.15 * p.tailHeight, 1]), 'goldDeep', { role: 'tail', smoothAngle: 60 })
      : P('tail', 'Long sickle feather fan', 'extrude', { outline: tailOutline(p.tailSpread, wild), depth: 0.06 },
          T([0, bodyY + 0.17, -0.7], [regal ? -25 : -12, 0, wild ? 18 : 0], [1, 1.28 * p.tailHeight, 1]), 'goldDeep', { role: 'tail' }),
    // Muscular tapered raptor thighs -> shins + 4-talon dewclaw feet
    P('leg', 'Sculpted raptor legs', 'tube', { path: [[0.3, hipY + 0.12, -0.04], [0.35, hipY * 0.52, 0.06], [0.32, 0.065, 0.06]], radii: [0.125, 0.062, 0.054], sides: ver >= 12 ? 16 : ver >= 11 ? 12 : ver >= 9 ? 8 : 3, capStart: false, capEnd: false }, T(), 'leg', { mirror: true, role: 'leg', smoothAngle: 75 }),
    P('foot', 'Four raptor talons', 'custom', talonsV6(), T([0.32, 0, 0.06]), 'leg', { mirror: true, role: 'foot' }),
    ...(ver >= 10 ? [
      // Layered 3D wing shoulder covert plumage overlapping the primary wings
      P('wing_covert', 'Wing shoulder coverts', 'custom',
        sculptedHairLock([[0.15, 0.16, 0.05], [-0.15, 0.28, 0.11], [-0.52, 0.22, 0.08], [-0.78, 0.05, 0.02]], [0.16, 0.18, 0.12, 0], 0.045),
        T([0.74 * bw, bodyY + (wild ? 0.20 : 0.12), -0.05], [-15 * p.wingLift, -75 + 22 * p.wingLift, wild ? -48 : -10 - 12 * p.wingLift], [p.wingSize * 0.92, p.wingSize * 0.92, 1]),
        regal ? 'goldLight' : black ? 'flame' : 'crest', { mirror: true, role: 'wing', smoothAngle: 60 }),
      // Cascading 3D tail saddle coverts fanning at the base of the 7 long sickle plumes
      P('tail_covert', 'Tail saddle coverts', 'custom', sculptedBossTail(p.tailSpread * 0.85, wild),
        T([0, bodyY + 0.10, -0.58], [regal ? -32 : -22, 0, wild ? 10 : 0], [0.82, 0.65 * p.tailHeight, 0.85]),
        regal ? 'trim' : black ? 'goldLight' : 'goldLight', { role: 'tail', smoothAngle: 60 }),
      // Swept 3D cheek plumes framing the head & eyes
      P('cheek_plume', 'Swept cheek plume', 'custom',
        sculptedHairLock([[0.22 * hs, -0.02 * hs, 0.12 * hs], [0.36 * hs, -0.08 * hs, 0.02 * hs], [0.46 * hs, -0.18 * hs, -0.14 * hs]], [0.08 * hs, 0.06 * hs, 0], 0.025 * hs),
        T([0, headY, hz]), regal ? 'goldLight' : black ? 'goldDeep' : 'crest', { mirror: true, role: 'head', smoothAngle: 55 }),
      // Feathered ankle cuffs flaring above the scaly shins
      P('leg_cuff', 'Feathered thigh ruff', 'lathe', { profile: [[0.145, -0.04], [0.11, 0.08]], segments: ver >= 12 ? 22 : ver >= 11 ? 16 : 10 },
        T([0.33, hipY * 0.72, 0.03], [8, 0, 0]), regal ? 'goldLight' : black ? 'goldDeep' : 'goldLight', { mirror: true, role: 'leg', smoothAngle: 55 }),
    ] : []),
  ];

  if (regal) {
    if (p.halo >= 0.5) parts.push(P('halo', 'Radiant solar aureole', 'custom', ver >= 12 ? aureoleV12(0.58 * p.haloSize) : ver >= 11 ? aureoleV11(0.58 * p.haloSize) : ver >= 9 ? aureoleV9(0.58 * p.haloSize) : aureoleV6(0.58 * p.haloSize), T([0, headY + 0.22, hz - hr - 0.13]), 'halo', { role: 'halo' }));
    for (let i = 0; i < 3; i++) parts.push(P('royal_mantle_' + i, 'Royal neck feather ' + (i + 1), 'plate',
      { outline: [[-0.105, 0.15], [0.125, 0.11], [0.085, -0.09], [0, -0.32], [-0.085, -0.12]] },
      T([0.25 + i * 0.13, headY - hr * 0.82 - i * 0.12, 0.51 - i * 0.045], [-16, 22, -18 - i * 12]),
      i % 2 ? 'trim' : 'crest', { mirror: true, role: 'mantle' }));
    parts.push(
      P('royal_gem_bezel', 'Gold breast bezel', 'plate', { outline: polygon(6, 0.12, 0.15) }, T([0, bodyY + 0.2, 0.90]), 'trim', { role: 'ornament' }),
      ver >= 10 ? P('royal_gem', 'Ruby breast seal', 'blob', { rx: 0.085, ry: 0.115, rz: 0.055, lat: 4, lon: 8, e1: 0.65, e2: 0.65 }, T([0, bodyY + 0.2, 0.92]), 'crest', { role: 'ornament', smoothAngle: 25 }) : P('royal_gem', 'Ruby breast seal', 'plate', { outline: polygon(4, 0.08, 0.11) }, T([0, bodyY + 0.2, 0.92]), 'crest', { role: 'ornament' }),
    );
  }
  if (black) {
    const anchors = [
      [0.35, bodyY + 0.43, 0.5, -24, 1.18, 14],
      [0.67 * bw, bodyY + 0.13, 0.19, -39, 1.28, 35],
      [0.77 * bw, bodyY - 0.13, -0.15, -48, 1.15, 70],
      [0.43, bodyY + 0.3, -0.58, -12, 1.42, -30],
      [0.2, headY + 0.13, hz - 0.1, -18, 0.88, 35],
      [0.21, bodyY - 0.2, 0.75, 12, 0.92, 0],
    ];
    for (const [i, a] of anchors.entries()) parts.push(
      ver >= 8
        ? P('black_flame_' + i, 'Blackflame tongue ' + (i + 1), 'custom', ver >= 9 ? sculpted3DFlameHigh(0.96, i < 4 ? 0.18 : 0.15, i % 2 ? 0.26 : -0.24) : sculpted3DFlame(0.92, i < 4 ? 0.17 : 0.14, i % 2 ? 0.24 : -0.22),
            T([a[0], a[1], a[2]], [-8, a[5], a[3]], [0.92, a[4], 1]), 'flame', { role: 'flame', mirror: true, smoothAngle: 55 })
        : P('black_flame_' + i, 'Blackflame tongue ' + (i + 1), 'plate',
            { outline: i < 4 ? razorFlameOutline : flameOutline }, T([a[0], a[1], a[2]], [-8, a[5], a[3]], [0.92, a[4], 1]), 'flame', { role: 'flame', mirror: true })
    );
    parts.push(
      P('armor_chest', 'Charred breast scales', 'plate', { outline: [[-0.29, 0.15], [0.29, 0.15], [0.19, -0.22], [0, -0.33], [-0.19, -0.22]] }, T([0, bodyY + 0.06, 0.88], [-12, 0, 0]), 'goldDeep', { role: 'armor' }),
      P('armor_shoulder', 'Burned shoulder feathers', 'plate', { outline: [[-0.21, -0.06], [0.19, -0.08], [0.3, 0.13], [0, 0.28], [-0.23, 0.12]] }, T([0.69 * bw, bodyY + 0.32, 0.21], [0, 25, -20]), 'flame', { role: 'armor', mirror: true }),
      P('battle_scar', 'Ashen eye scar', 'plate', { outline: [[-0.025, -0.1], [0.02, -0.08], [0.04, 0.12]] }, T([0.23 * hs, headY + 0.04, eyeZ + 0.025], [0, 20, 0]), 'flame', { role: 'scar' }),
    );
  }
  if (wild) {
    parts.push(
      P('eye_r', 'Uneven right eye', 'plate', { outline: polygon(7, 0.13 * p.eyeSize, 0.12 * p.eyeSize) }, T([0.205 * hs, headY + 0.16 * hs, eyeZ + 0.01], [0, 20, 14], [hs, hs, hs]), 'eyeWhite', { role: 'eye' }),
      P('iris_r', 'Off-center right pupil', 'plate', { outline: polygon(4, 0.018, 0.024) }, T([0.23 * hs, headY + 0.185 * hs, eyeZ + 0.025], [0, 20, 0], [hs, hs, hs]), 'iris', { role: 'eye' }),
      P('brow_r', 'Lowered right eyebrow', 'plate', { outline: [[-0.12, 0], [0.13, -0.02], [0.13, 0.025], [-0.1, 0.055]] }, T([0.21 * hs, headY + 0.28 * hs, eyeZ + 0.015], [0, 20, -27], [hs, hs, hs]), 'brow', { role: 'eye' }),
      P('maw', 'Open black maw', 'plate', { outline: [[-0.11, 0.08], [0.11, 0.08], [0.09, -0.13], [0, -0.2], [-0.09, -0.13]] }, T([0, headY - 0.16 * hs, front - 0.045]), 'flame', { role: 'mouth' }),
      ver >= 8
        ? P('wing_r', 'Drooping torn wing', 'custom', ver >= 12 ? sculptedBossWingConsole(true) : ver >= 11 ? sculptedBossWingUltra(true) : ver >= 9 ? sculptedBossWingHigh(true) : sculptedBossWing(true), T([-0.74 * bw, bodyY + 0.14, -0.08], [14, 68, 12], [p.wingSize * 0.8, p.wingSize * 0.8, 1]), 'goldDeep', { role: 'wing', smoothAngle: 55 })
        : P('wing_r', 'Drooping torn wing', 'extrude', { outline: wingOutlineV6(true), depth: 0.07 }, T([-0.74 * bw, bodyY - 0.05, -0.08], [18, 68, 20], [p.wingSize * 0.8, p.wingSize * 0.8, 1]), 'goldDeep', { role: 'wing' }),
    );
    for (let i = 0; i < 3; i++) parts.push(P('flame_vane_' + i, 'Ragged plague feather ' + (i + 1), 'plate',
      { outline: featherOutline }, T([0.35 + i * 0.16, headY - hr * 0.8 - i * 0.18, 0.3 - i * 0.08], [-12, 20, -58 - i * 9], [0.78, 0.88, 1]),
      i % 2 ? 'crest' : 'goldDeep', { role: 'feather', mirror: true }));
    tiltHead(parts, headY, -12);
  }
  if (ver >= 7) {
    for (const part of parts) {
      if (part.role === 'flame' || part.role === 'eye' || part.role === 'mouth' || part.role === 'scar') continue;
      if (part.role === 'body') part.shade = { min: 0.64, max: 1.0 };
      else if (part.role === 'belly') part.shade = { min: 0.72, max: 1.0 };
      else if (part.role === 'wing' || part.role === 'tail') part.shade = { min: 0.60, max: 1.0 };
      else if (part.role === 'mantle' || part.role === 'armor' || part.role === 'feather') part.shade = { min: 0.66, max: 1.0 };
      else if (part.role === 'leg' || part.role === 'foot') part.shade = { min: 0.66, max: 0.98 };
      else if (part.role === 'halo') part.shade = { min: 0.85, max: 1.0 };
      else part.shade = { min: 0.74, max: 1.0 };
    }
  }
  return poseBoss(parts, p.__pose, bodyY, headY, hz, ver);
}

function crestOutline(h: number, wild: boolean): Vec2[] {
  return (wild
    ? [[-0.32, 0], [0.28, 0], [0.4, 0.44], [0.03, 0.2], [-0.06, 0.6], [-0.2, 0.13]]
    : [[-0.3, 0], [0.27, 0], [0.2, 0.52], [0.04, 0.25], [-0.08, 0.58], [-0.22, 0.2]] as Vec2[]).map(([x, y]) => [x, y * h]);
}
function eyeOutline(s: number, regal: boolean): Vec2[] {
  return (regal
    ? [[-0.13, -0.025], [0, -0.065], [0.12, -0.015], [0.12, 0.04], [-0.1, 0.065]]
    : [[-0.13, -0.04], [-0.02, -0.07], [0.12, -0.02], [0.1, 0.06], [-0.1, 0.08]] as Vec2[]).map(([x, y]) => [x * s, y * s]);
}
function wingOutline(wild: boolean): Vec2[] {
  return wild ? [[0.36, 0.12], [-0.3, 0.4], [-0.95, 0.16], [-0.44, -0.05], [-0.72, -0.37]]
    : [[0.36, 0.12], [-0.3, 0.4], [-0.95, 0.16], [-0.55, -0.3], [0.26, -0.12]];
}
/** 7-point notched flight-feather wing silhouette (72v per wing). */
function wingOutlineV6(wild: boolean): Vec2[] {
  return wild
    ? [[0.36, 0.12], [-0.28, 0.42], [-0.98, 0.22], [-0.54, 0.04], [-0.88, -0.18], [-0.38, -0.14], [-0.66, -0.42]]
    : [[0.36, 0.12], [-0.28, 0.42], [-0.98, 0.20], [-0.62, 0.02], [-0.86, -0.18], [-0.44, -0.34], [0.28, -0.14]];
}
function tailOutline(s: number, wild: boolean): Vec2[] {
  return ([[0, -0.05], [0.46, 0.72], [0.27, 0.6], [0.18, wild ? 0.8 : 1.12], [0, 0.82], [-0.2, wild ? 1.12 : 1.04], [-0.28, 0.64], [-0.46, 0.76]] as Vec2[]).map(([x, y]) => [x * s, y]);
}
function talons(): IndexedMesh {
  return [-1, 0, 1].reduce((mesh, side) => appendMesh(mesh, tube({
    path: [[0, 0.06, 0], [side * 0.18, 0.008, side ? 0.19 : 0.29]],
    radii: [0.045, 0], sides: 3, capStart: false, capEnd: false,
  })), emptyMesh());
}
/** 3 forward raptor talons + 1 rear dewclaw spur (36v per foot). */
function talonsV6(): IndexedMesh {
  const fwd = [-1, 0, 1].reduce((mesh, side) => appendMesh(mesh, tube({
    path: [[0, 0.062, 0], [side * 0.19, 0.008, side ? 0.21 : 0.31]],
    radii: [0.046, 0], sides: 3, capStart: false, capEnd: false,
  })), emptyMesh());
  return appendMesh(fwd, tube({
    path: [[0, 0.062, 0], [0, 0.012, -0.16]],
    radii: [0.036, 0], sides: 3, capStart: false, capEnd: false,
  }));
}
function aureole(r: number): IndexedMesh {
  const mesh = emptyMesh(), n = 12;
  for (let i = 0; i < n; i++) for (const s of [1, 0.85]) {
    const a = Math.PI / 2 + i * Math.PI * 2 / n;
    const x = Math.cos(a) * r * s, y = Math.sin(a) * r * s;
    mesh.positions.push(x, y, 0); mesh.uvs.push(0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    mesh.indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return mesh;
}
/** Open solar aureole ring + 8 radiant sun-ray spikes (96v). */
function aureoleV6(r: number): IndexedMesh {
  const mesh = aureole(r);
  const rays = 8;
  for (let i = 0; i < rays; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / rays;
    const da = 0.09;
    const base = mesh.positions.length / 3;
    const p0x = Math.cos(a - da) * r * 0.98, p0y = Math.sin(a - da) * r * 0.98;
    const p1x = Math.cos(a + da) * r * 0.98, p1y = Math.sin(a + da) * r * 0.98;
    const tipR = i % 2 === 0 ? r * 1.28 : r * 1.16;
    const tx = Math.cos(a) * tipR, ty = Math.sin(a) * tipR;
    mesh.positions.push(p0x, p0y, 0, p1x, p1y, 0, tx, ty, 0);
    mesh.uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    mesh.indices.push(base, base + 2, base + 1);
  }
  return mesh;
}
function tiltHead(parts: PartDoc[], y: number, degrees: number) {
  const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  for (const p of parts) if (faceIds.has(p.id)) {
    const [x, py, pz] = p.transform.t, dy = py - y;
    p.transform = { ...p.transform, t: [x * c - dy * s, y + x * s + dy * c, pz], r: [p.transform.r[0], p.transform.r[1], p.transform.r[2] + degrees] };
  }
}
function mythicPresets(): TemplatePreset[] {
  return [
    { id: 'golden_chicken_phase1', name: 'Phase 1 - Gilded Champion',
      description: 'Poised solar monarch: upright bearing, radiant spiked aureole, crown crest, neck hackles and layered crimson-and-gold mantle.',
      params: { phase: 1 }, materials: () => {
        const m = goldenChicken.materials();
        m.gold.color = [0.93, 0.62, 0.12]; m.gold.metalness = 0.4;
        m.goldLight.color = [1, 0.84, 0.37]; m.goldDeep.color = [0.58, 0.29, 0.06];
        m.crest.color = [0.6, 0.035, 0.075]; m.iris.color = [0.19, 0.065, 0.015];
        m.halo.color = [1, 0.84, 0.34]; m.halo.texture = 'metal'; m.halo.roughness = 0.22; m.halo.metalness = 0.65; m.gold.roughness = 0.26; m.gold.metalness = 0.56; return m;
      } },
    { id: 'golden_chicken_phase2', name: 'Phase 2 - Blackflame Phoenix',
      description: 'A cursed phoenix wrapped in razor-forked jet-black flames; bright yellow plumage, dark bronze accents and a predatory stare.',
      params: { phase: 2, bodyWidth: 1.08, bodyHeight: 1, chestPuff: 0.6, headSize: 1, legLength: 0.9,
        crestHeight: 1.5, wingSize: 1.4, wingLift: 0.9, tailHeight: 1.4, tailSpread: 0.85, halo: 0, eyeSize: 1, fierceness: 0.95 },
      materials: () => {
        const m = goldenChicken.materials();
        m.gold.color = [1, 0.78, 0.045]; m.goldLight.color = [1, 0.93, 0.36];
        m.goldDeep.color = [0.24, 0.16, 0.055]; m.crest.color = [0.45, 0.07, 0.035];
        m.beak.color = [1, 0.64, 0.075]; m.leg.color = [0.94, 0.54, 0.065];
        m.gold.roughness = 0.65; m.gold.metalness = 0.12;
        m.iris.color = [0.85, 0.08, 0.025]; m.eyeWhite.color = [1, 0.65, 0.24];
        m.brow.color = [0.014, 0.009, 0.012]; return m;
      } },
    { id: 'golden_chicken_phase3', name: 'Phase 3 - Deranged Poltriumph',
      description: 'Green plague sovereign: cocked head, uneven bulging eyes, pinpoint pupils, gaping beak and torn unequal wings.',
      params: { phase: 3, bodyWidth: 1.3, bodyHeight: 0.92, chestPuff: 0.7, headSize: 1.15, legLength: 0.8,
        crestHeight: 1.6, beakLength: 1.15, wingSize: 1.45, wingLift: 1, tailHeight: 1.7, tailSpread: 1.4,
        halo: 0, eyeSize: 1.15, fierceness: 1 },
      materials: () => {
        const m = goldenChicken.materials();
        m.gold.color = [0.23, 0.63, 0.09]; m.goldLight.color = [0.61, 0.87, 0.15];
        m.goldDeep.color = [0.055, 0.23, 0.08]; m.goldDeep.texture = 'foliage'; m.crest.color = [0.42, 0.78, 0.07];
        m.beak.color = [0.69, 0.82, 0.14]; m.leg.color = [0.23, 0.34, 0.055];
        m.eyeWhite.color = [0.96, 1, 0.69]; m.iris.color = [0.19, 0.014, 0.012]; m.brow.color = [0.06, 0.18, 0.025];
        m.trim.color = [0.52, 0.76, 0.12]; return m;
      } },
  ];
}

function aureoleV9(r: number): IndexedMesh {
  const mesh = emptyMesh(), n = 24;
  for (let i = 0; i < n; i++) for (const s of [1, 0.84]) {
    const a = Math.PI / 2 + i * Math.PI * 2 / n;
    const x = Math.cos(a) * r * s, y = Math.sin(a) * r * s;
    mesh.positions.push(x, y, 0); mesh.uvs.push(0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    mesh.indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / rays;
    const da = 0.075;
    const base = mesh.positions.length / 3;
    const tipR = i % 2 === 0 ? r * 1.32 : r * 1.18;
    mesh.positions.push(Math.cos(a - da) * r * 0.98, Math.sin(a - da) * r * 0.98, 0,
      Math.cos(a + da) * r * 0.98, Math.sin(a + da) * r * 0.98, 0,
      Math.cos(a) * tipR, Math.sin(a) * tipR, 0);
    mesh.uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    mesh.indices.push(base, base + 2, base + 1);
  }
  return mesh;
}

function aureoleV11(r: number): IndexedMesh {
  const mesh = emptyMesh(), n = 32;
  for (let i = 0; i < n; i++) for (const s of [1, 0.84]) {
    const a = Math.PI / 2 + i * Math.PI * 2 / n;
    const x = Math.cos(a) * r * s, y = Math.sin(a) * r * s;
    mesh.positions.push(x, y, 0); mesh.uvs.push(0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    mesh.indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const rays = 16;
  for (let i = 0; i < rays; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / rays;
    const da = 0.062;
    const base = mesh.positions.length / 3;
    const tipR = i % 2 === 0 ? r * 1.34 : r * 1.18;
    mesh.positions.push(Math.cos(a - da) * r * 0.98, Math.sin(a - da) * r * 0.98, 0,
      Math.cos(a + da) * r * 0.98, Math.sin(a + da) * r * 0.98, 0,
      Math.cos(a) * tipR, Math.sin(a) * tipR, 0);
    mesh.uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    mesh.indices.push(base, base + 2, base + 1);
  }
  return mesh;
}

function aureoleV12(r: number): IndexedMesh {
  const mesh = emptyMesh(), n = 48;
  for (let i = 0; i < n; i++) for (const s of [1, 0.84]) {
    const a = Math.PI / 2 + i * Math.PI * 2 / n;
    const x = Math.cos(a) * r * s, y = Math.sin(a) * r * s;
    mesh.positions.push(x, y, 0); mesh.uvs.push(0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    mesh.indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const rays = 24;
  for (let i = 0; i < rays; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / rays;
    const da = 0.048;
    const base = mesh.positions.length / 3;
    const tipR = i % 2 === 0 ? r * 1.36 : r * 1.18;
    mesh.positions.push(Math.cos(a - da) * r * 0.98, Math.sin(a - da) * r * 0.98, 0,
      Math.cos(a + da) * r * 0.98, Math.sin(a + da) * r * 0.98, 0,
      Math.cos(a) * tipR, Math.sin(a) * tipR, 0);
    mesh.uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    mesh.indices.push(base, base + 2, base + 1);
  }
  return mesh;
}
