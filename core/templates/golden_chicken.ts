// Mythic Golden Chicken: one shared template, three distinct phase identities.
// Stable part ids remain override contracts. v1-v3 resolve through the frozen
// pre-mythic builder. Tests pin the verified v3 geometry hashes.
import type { Vec2, IndexedMesh } from '../geom';
import { polygon, tube, appendMesh, emptyMesh } from '../geom';
import type { PartDoc } from '../doc';
import { P, T, mat, type Template, type TemplatePreset } from './types';
import { goldenChickenV3 } from './golden_chicken_v3';
import { poseBoss } from '../bossRig';

const flameOutline: Vec2[] = [[-0.16, 0], [0.15, 0.02], [0.24, 0.37], [0.07, 0.24], [0.12, 0.83], [-0.19, 0.32]];
const curlingFlameOutline: Vec2[] = [[-0.16, 0], [0.15, 0.02], [0.25, 0.3], [0.09, 0.23], [0.12, 0.72], [-0.09, 0.87], [-0.035, 0.48], [-0.19, 0.28]];
const featherOutline: Vec2[] = [[-0.12, 0], [0.13, 0.04], [0.17, 0.4], [0.03, 0.3], [-0.04, 0.68], [-0.14, 0.2]];
const faceIds = new Set(['head', 'crest', 'crest_side', 'beak_upper', 'beak_lower', 'wattle', 'eye', 'iris', 'shine', 'brow', 'eye_r', 'iris_r', 'brow_r', 'maw']);

export const goldenChicken: Template = {
  ...goldenChickenV3,
  version: 5,
  name: 'Golden Chicken (mythic phases)',
  description: 'A regal solar rooster, a blackflame phoenix, and a deranged green Poltriumph. Shared face, crown crest and hooked beak.',
  defaults: { ...goldenChickenV3.defaults, bodyWidth: 0.95, bodyHeight: 1.08, chestPuff: 0.8, headSize: 0.95,
    crestHeight: 1.3, wingSize: 1.1, wingLift: 0.2, tailHeight: 1.25, tailSpread: 1.05, eyeSize: 1,
    fierceness: 0.45, haloSize: 1.15 },
  params: goldenChickenV3.params.map(s => s.key === 'phase' ? { ...s, label: 'Phase (1 regal / 2 blackflame / 3 deranged)' } : s),
  presets: mythicPresets(),
  materials: () => ({
    ...goldenChickenV3.materials(),
    flame: mat('flame', 'Jet-black supernatural flame', [0.002, 0.002, 0.003], { roughness: 1, metalness: 0 }),
    trim: mat('trim', 'Royal gold filigree', [1, 0.76, 0.23], { roughness: 0.3, metalness: 0.45 }),
  }),
  build: p => {
    if (p.__templateVersion !== undefined && p.__templateVersion < 4) return goldenChickenV3.build(p);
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
        T([0.27 + i * 0.13, headY - hr * 0.85 - i * 0.13, 0.49 - i * 0.045], [-8, 18, -15 - i * 12]),
        i % 2 ? 'trim' : 'crest', { mirror: true, role: 'mantle' }));
      parts.push(P('royal_gem', 'Ruby breast seal', 'plate', { outline: polygon(4, 0.08, 0.11) }, T([0, bodyY + 0.2, 0.91]), 'crest', { role: 'ornament' }));
    }
    if (black) {
      // Each tongue has a wide anchored root, a returning hook and a tapered tip.
      // Crossed orientations keep the shroud readable from front, profile and arena view.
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
      // Keep old phase-specific ids available to existing overrides.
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
      // Head-cocking is deliberately asymmetric; it is not a mirror preset.
      tiltHead(parts, headY, -12);
    }
    return poseBoss(parts, p.__pose, bodyY, headY, hz, p.__templateVersion ?? 5);
  },
};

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
function tailOutline(s: number, wild: boolean): Vec2[] {
  return ([[0, -0.05], [0.46, 0.72], [0.27, 0.6], [0.18, wild ? 0.8 : 1.12], [0, 0.82], [-0.2, wild ? 1.12 : 1.04], [-0.28, 0.64], [-0.46, 0.76]] as Vec2[]).map(([x, y]) => [x * s, y]);
}
function talons(): IndexedMesh {
  return [-1, 0, 1].reduce((mesh, side) => appendMesh(mesh, tube({
    path: [[0, 0.06, 0], [side * 0.18, 0.008, side ? 0.19 : 0.29]],
    radii: [0.045, 0], sides: 3, capStart: false, capEnd: false,
  })), emptyMesh());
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
function tiltHead(parts: PartDoc[], y: number, degrees: number) {
  const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  for (const p of parts) if (faceIds.has(p.id)) {
    // Resolve mirrored face elements above before rolling to keep unequal eyes.
    const [x, py, pz] = p.transform.t, dy = py - y;
    p.transform = { ...p.transform, t: [x * c - dy * s, y + x * s + dy * c, pz], r: [p.transform.r[0], p.transform.r[1], p.transform.r[2] + degrees] };
  }
}
function mythicPresets(): TemplatePreset[] {
  return [
    { id: 'golden_chicken_phase1', name: 'Phase 1 - Gilded Champion',
      description: 'Poised solar monarch: upright bearing, open aureole, crown crest and layered crimson-and-gold mantle.',
      params: { phase: 1 }, materials: () => {
        const m = goldenChicken.materials();
        m.gold.color = [0.93, 0.62, 0.12]; m.gold.metalness = 0.4;
        m.goldLight.color = [1, 0.84, 0.37]; m.goldDeep.color = [0.58, 0.29, 0.06];
        m.crest.color = [0.6, 0.035, 0.075]; m.iris.color = [0.19, 0.065, 0.015];
        m.halo.color = [1, 0.82, 0.32]; return m;
      } },
    { id: 'golden_chicken_phase2', name: 'Phase 2 - Blackflame Phoenix',
      description: 'A cursed phoenix wrapped in hooked jet-black flames; bright yellow plumage, dark bronze accents and a predatory stare.',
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
        m.goldDeep.color = [0.055, 0.23, 0.08]; m.crest.color = [0.42, 0.78, 0.07];
        m.beak.color = [0.69, 0.82, 0.14]; m.leg.color = [0.23, 0.34, 0.055];
        m.eyeWhite.color = [0.96, 1, 0.69]; m.iris.color = [0.19, 0.014, 0.012]; m.brow.color = [0.06, 0.18, 0.025];
        m.trim.color = [0.52, 0.76, 0.12]; return m;
      } },
  ];
}
