// Golden Chicken shared phase template. Original stylized design: a proud, top-heavy
// golden rooster with a three-lobed flame crest, a sun-halo behind the head,
// fingered wing feathers, a tall sickle tail fan and fierce anime eyes.
// Budgeted for the documented boss range (render-budgets.md: 800-1,200 vertices).
import type { Vec2 } from '../geom';
import { polygon } from '../geom';
import { P, T, mat, type Template, type TemplatePreset } from './types';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const goldenChickenV3: Template = {
  id: 'golden_chicken', version: 3, name: 'Golden Chicken (three phases)', category: 'boss', backend: 'procedural-template',
  description: 'Supernatural golden rooster boss: flame crest, sun halo, fingered wings, sickle tail.',
  defaults: {
    phase: 1, bodyWidth: 1, bodyHeight: 1, chestPuff: 0.5, headSize: 1, crestHeight: 1, beakLength: 1,
    wingSize: 1, wingLift: 0.45, tailHeight: 1, tailSpread: 1, legLength: 1, eyeSize: 1.25, fierceness: 0.6,
    halo: 1, haloSize: 1, detail: 1,
  },
  presets: goldenChickenV3Presets(),
  params: [
    { key: 'phase', label: 'Phase (1 gilded / 2 armored / 3 blazing)', min: 1, max: 3, step: 1, group: 'Identity' },
    { key: 'bodyWidth', label: 'Body width', min: 0.6, max: 1.5, group: 'Proportions', synonyms: ['body width', 'width', 'wide', 'broad', 'fat', 'chubby', 'bulk'] },
    { key: 'bodyHeight', label: 'Body height', min: 0.7, max: 1.4, group: 'Proportions', synonyms: ['body height', 'tall', 'height'] },
    { key: 'chestPuff', label: 'Chest puff', min: 0, max: 1, group: 'Proportions', synonyms: ['chest', 'breast', 'puffed'] },
    { key: 'headSize', label: 'Head size', min: 0.7, max: 1.5, group: 'Head', synonyms: ['head'] },
    { key: 'crestHeight', label: 'Crest height', min: 0.4, max: 1.8, group: 'Head', synonyms: ['crest', 'comb', 'flame'] },
    { key: 'beakLength', label: 'Beak length', min: 0.6, max: 1.6, group: 'Head', synonyms: ['beak', 'bill'] },
    { key: 'eyeSize', label: 'Eye size', min: 0.6, max: 1.6, group: 'Face', synonyms: ['eye', 'eyes'] },
    { key: 'fierceness', label: 'Fierceness', min: 0, max: 1, group: 'Face', synonyms: ['fierce', 'angry', 'serious', 'menacing', 'intimidating', 'expression'], downWords: ['friendly', 'calm', 'gentle', 'cute'] },
    { key: 'wingSize', label: 'Wing size', min: 0.6, max: 1.6, group: 'Wings', synonyms: ['wing', 'wings', 'wingspan'] },
    { key: 'wingLift', label: 'Wing lift', min: 0, max: 1, group: 'Wings', synonyms: ['wing lift', 'raise wings', 'spread'] },
    { key: 'tailHeight', label: 'Tail height', min: 0.5, max: 1.8, group: 'Tail', synonyms: ['tail'] },
    { key: 'tailSpread', label: 'Tail spread', min: 0.5, max: 1.6, group: 'Tail', synonyms: ['tail spread', 'fan'] },
    { key: 'legLength', label: 'Leg length', min: 0.6, max: 1.5, group: 'Proportions', synonyms: ['leg', 'legs'] },
    { key: 'halo', label: 'Sun halo (0/1)', min: 0, max: 1, step: 1, group: 'Supernatural', synonyms: ['halo', 'aura', 'sun'] },
    { key: 'haloSize', label: 'Halo size', min: 0.6, max: 1.6, group: 'Supernatural', synonyms: ['halo size'] },
    { key: 'detail', label: 'Detail', min: 0.5, max: 1.5, group: 'Export', synonyms: ['detail', 'resolution', 'smoothness'] },
  ],
  aliases: { body: ['body', 'torso'], head: ['head'], crest: ['crest', 'comb'], beak: ['beak', 'bill'], wing: ['wing', 'wings'], tail: ['tail'], leg: ['leg', 'legs'], foot: ['foot', 'feet', 'talon', 'talons', 'claws'], eye: ['eye', 'eyes'], halo: ['halo', 'aura'], wattle: ['wattle'], brow: ['brow', 'brows', 'eyebrow', 'eyebrows'], belly: ['belly', 'chest'] },
  materials: () => ({
    gold: mat('gold', 'Golden plumage', [0.96, 0.70, 0.16], { roughness: 0.45, metalness: 0.25 }),
    goldLight: mat('goldLight', 'Pale gold feathers', [1.0, 0.86, 0.42], { roughness: 0.55, metalness: 0.15 }),
    goldDeep: mat('goldDeep', 'Deep amber feathers', [0.82, 0.45, 0.08], { roughness: 0.6, metalness: 0.2 }),
    crest: mat('crest', 'Flame crest', [0.93, 0.20, 0.07], { roughness: 0.7 }),
    beak: mat('beak', 'Beak', [1.0, 0.58, 0.12], { roughness: 0.5 }),
    leg: mat('leg', 'Legs', [0.95, 0.50, 0.10], { roughness: 0.7 }),
    eyeWhite: mat('eyeWhite', 'Eye white', [0.98, 0.97, 0.92], { roughness: 0.4 }),
    iris: mat('iris', 'Iris', [0.30, 0.07, 0.02], { roughness: 0.3 }),
    shine: mat('shine', 'Eye shine', [1, 1, 1], { roughness: 0.2 }),
    brow: mat('brow', 'Brow feathers', [0.42, 0.16, 0.04], { roughness: 0.8 }),
    halo: mat('halo', 'Sun halo', [1.0, 0.96, 0.72], { roughness: 0.3, metalness: 0.1, emissive: 0 }),
  }),
  build: (p) => {
    const d = p.detail ?? 1; const res = (n: number) => Math.max(3, Math.round(n * d));
    const phase = Math.round(p.phase ?? 1);
    const bw = p.bodyWidth, bh = p.bodyHeight, ll = p.legLength;
    const hipY = 0.78 * ll; // top of the legs
    const bodyY = hipY + 0.55 * bh, bodyRy = 0.68 * bh;
    const hs = p.headSize; const headR = 0.4 * hs;
    const headY = bodyY + bodyRy * 0.95 + headR * 0.55, headZ = 0.42;
    const front = headZ + headR; // front of the face
    const eye = p.eyeSize, fierce = p.fierceness;
    const parts = [
      // ---- body
      P('body', 'Body', 'blob', { rx: 0.78 * bw, ry: bodyRy, rz: 0.86, lat: res(4), lon: res(7), e1: 0.95, e2: 1 }, T([0, bodyY, -0.08], [-14, 0, 0]), 'gold', { role: 'body', smoothAngle: 70 }),
      P('belly', 'Chest plumage', 'blob', { rx: 0.6 * bw, ry: 0.52 * bh, rz: 0.4 + 0.2 * p.chestPuff, lat: res(3), lon: res(5) }, T([0, bodyY + 0.08, 0.38 + 0.12 * p.chestPuff], [-20, 0, 0]), 'goldLight', { role: 'belly', smoothAngle: 70 }),
      // ---- head
      P('head', 'Head', 'blob', { rx: headR, ry: headR * 0.98, rz: headR, lat: res(3), lon: res(7) }, T([0, headY, headZ]), 'gold', { role: 'head', smoothAngle: 70 }),
      // three flame blades: the centre blade is side-on (classic comb), the two outer blades splay
      // toward the camera so the crest still reads from the oblique gameplay view
      P('crest', 'Flame crest', 'extrude', { outline: crestOutline(p.crestHeight), depth: 0.11 }, T([0, headY + headR * 0.7, headZ - 0.02], [0, -90, 0], [hs, hs, hs]), 'crest', { role: 'crest', smoothAngle: 0 }),
      P('crest_side', 'Crest flame (side)', 'plate', { outline: sideFlameOutline(p.crestHeight) }, T([0.14 * hs, headY + headR * 0.5, headZ + 0.06], [-8, 18, -30], [1.5 * hs, 1.5 * hs, 1.5 * hs]), 'crest', { role: 'crest', mirror: true, smoothAngle: 0 }),
      P('beak_upper', 'Upper beak', 'tube', { path: [[0, 0, 0], [0, -0.02, 0.2 * p.beakLength], [0, -0.12, 0.36 * p.beakLength]], radii: [0.14 * hs, 0.08 * hs, 0], sides: 4, flatten: 0.75, capEnd: false }, T([0, headY - 0.02 * hs, front - 0.08]), 'beak', { role: 'beak', smoothAngle: 0 }),
      P('beak_lower', 'Lower beak', 'tube', { path: [[0, 0, 0], [0, -0.05, 0.22 * p.beakLength]], radii: [0.09 * hs, 0], sides: 4, flatten: 0.6, capEnd: false }, T([0, headY - 0.14 * hs, front - 0.1]), 'beak', { role: 'beak', smoothAngle: 0 }),
      P('wattle', 'Wattle', 'blob', { rx: 0.06 * hs, ry: 0.11 * hs, rz: 0.05 * hs, lat: 3, lon: 5 }, T([0, headY - 0.3 * hs, front - 0.1]), 'crest', { role: 'face' }),
      // ---- face (single-sided plates sit just proud of the head surface)
      P('eye', 'Eye', 'plate', { outline: eyeOutline(eye, fierce) }, T([0.19 * hs, headY + 0.1 * hs, headZ + headR * 0.88], [0, 20, 0], [hs, hs, hs]), 'eyeWhite', { role: 'eye', mirror: true, smoothAngle: 0 }),
      P('iris', 'Iris', 'plate', { outline: polygon(6, 0.05 * eye, 0.07 * eye) }, T([0.215 * hs, headY + 0.095 * hs, headZ + headR * 0.88 + 0.012], [0, 20, 0], [hs, hs, hs]), 'iris', { role: 'eye', mirror: true, smoothAngle: 0 }),
      P('shine', 'Eye shine', 'plate', { outline: polygon(4, 0.018 * eye, 0.024 * eye) }, T([0.2 * hs, headY + 0.13 * hs, headZ + headR * 0.88 + 0.02], [0, 20, 0], [hs, hs, hs]), 'shine', { role: 'eye', mirror: true, smoothAngle: 0 }),
      P('brow', 'Brow', 'plate', { outline: [[-0.12, 0], [0.11, -0.03], [0.13, 0.015], [-0.1, 0.045]] as Vec2[] }, T([0.19 * hs, headY + 0.24 * hs, headZ + headR * 0.82 + 0.03], [0, 20, -lerp(4, 26, fierce)], [hs, hs, hs]), 'brow', { role: 'eye', mirror: true, smoothAngle: 0 }),
      // ---- wings (thin extrusions so they read edge-on from the oblique camera)
      P('wing', 'Wing', 'extrude', { outline: wingOutline(), depth: 0.08 }, T([0.74 * bw, bodyY + 0.05, -0.1], [lerp(0, -30, p.wingLift), -90 + lerp(8, 30, p.wingLift), lerp(-8, -28, p.wingLift)], [p.wingSize, p.wingSize, 1]), 'goldDeep', { role: 'wing', mirror: true, smoothAngle: 0 }),
      // ---- tail fan
      P('tail', 'Sickle tail', 'extrude', { outline: tailOutline(p.tailSpread), depth: 0.08 }, T([0, bodyY + 0.22, -0.72], [-16, 0, 0], [1.1, 1.3 * p.tailHeight, 1]), 'goldDeep', { role: 'tail', smoothAngle: 0 }),
      // ---- legs and feet
      P('leg', 'Leg', 'tube', { path: [[0.3, hipY + 0.1, -0.05], [0.36, hipY * 0.5, 0.1], [0.32, 0.06, 0.04]], radii: [0.1, 0.075, 0.07], sides: 5, capStart: false, capEnd: false }, T(), 'leg', { role: 'leg', mirror: true, smoothAngle: 60 }),
      P('foot', 'Talons', 'extrude', { outline: footOutline(), depth: 0.06 }, T([0.32, 0.03, 0.06], [90, 0, 0]), 'leg', { role: 'foot', mirror: true, smoothAngle: 0 }),
    ];
    if (p.halo >= 0.5) {
      parts.push(P('halo', 'Sun halo', 'plate', { outline: polygon(6, 0.6 * p.haloSize, 0.6 * p.haloSize, 0.7) }, T([0, headY + 0.3, headZ - headR - 0.18]), 'halo', { role: 'halo', smoothAngle: 0 }));
    }
    if (phase === 2) {
      // Hammered-gold armor adds mass without replacing the recognizable face.
      parts.push(
        P('armor_chest', 'Hammered breastplate', 'extrude', { outline: [[-0.34, 0.23], [0.34, 0.23], [0.4, -0.06], [0, -0.32], [-0.4, -0.06]], depth: 0.07 }, T([0, bodyY + 0.08, 0.88], [-12, 0, 0]), 'goldDeep', { role: 'armor' }),
        P('armor_shoulder', 'Angular shoulder guards', 'plate', { outline: [[-0.24, -0.15], [0.25, -0.12], [0.35, 0.06], [0, 0.24], [-0.28, 0.05]] }, T([0.77 * bw, bodyY + 0.36, 0.28], [0, 30, -18]), 'goldLight', { mirror: true, role: 'armor' }),
        P('battle_scar', 'Healed diagonal eye scar', 'plate', { outline: [[-0.05, -0.13], [0.01, -0.12], [0.07, 0.16], [0.03, 0.12]] }, T([0.22 * hs, headY + 0.08, headZ + headR * 0.88 + 0.03], [0, 20, 0]), 'brow', { role: 'scar' }),
      );
    }
    if (phase === 3) {
      // Solid flame silhouettes: base colours only, no unsupported emissive promise.
      for (let i = 0; i < 3; i++) parts.push(P('flame_vane_' + i, 'Solar wing flame ' + (i + 1), 'plate',
        { outline: [[-0.1, 0], [0.1, 0.04], [0.18, 0.4], [0.05, 0.29], [-0.03, 0.75], [-0.14, 0.24]] },
        T([0.63 + i * 0.22, bodyY - 0.04 + i * 0.1, -0.18 - i * 0.12], [-12, 12, -28 - i * 12], [1, 1.2, 1]),
        i % 2 ? 'goldLight' : 'crest', { mirror: true, role: 'flame', smoothAngle: 0 }));
    }
    return parts;
  },
};

function crestOutline(h: number): Vec2[] {
  // x = forward, y = up; three flame lobes, the front one tallest
  const pts: Vec2[] = [[-0.3, 0], [0.26, 0], [0.12, 0.46], [0.0, 0.22], [-0.09, 0.4], [-0.16, 0.16], [-0.3, 0.28], [-0.25, 0.06]];
  return pts.map(([x, y]) => [x, y * h]);
}
function sideFlameOutline(h: number): Vec2[] {
  // a single curling flame lick (x = forward, y = up)
  return ([[-0.12, 0], [0.12, 0], [0.1, 0.14], [0.02, 0.1], [0.04, 0.3], [-0.08, 0.12]] as Vec2[]).map(([x, y]) => [x, y * h]);
}
function eyeOutline(s: number, fierce: number): Vec2[] {
  // anime eye: tall rounded bottom, inner corner pulled down as fierceness rises
  const top = 0.11 - 0.04 * fierce;
  return ([[-0.11, -0.05], [-0.02, -0.085], [0.09, -0.06], [0.13, 0.01], [0.09, top], [-0.04, top + 0.01], [-0.12, 0.03]] as Vec2[]).map(([x, y]) => [x * s, y * s]);
}
function wingOutline(): Vec2[] {
  // x = forward(+)/back(-) along the body, y = up; fingered trailing feathers
  return [[0.42, 0.12], [-0.25, 0.42], [-0.9, 0.2], [-0.56, 0.04], [-0.6, -0.24], [-0.28, -0.12], [0.25, -0.14]];
}
function tailOutline(spread: number): Vec2[] {
  // x = lateral, y = up/back; sickle feathers curl outward at the tips
  return ([[0, -0.05], [0.5, 0.82], [0.28, 0.66], [0.2, 1.08], [0, 0.8], [-0.2, 1.08], [-0.28, 0.66], [-0.5, 0.82]] as Vec2[]).map(([x, y]) => [x * spread, y]);
}
function footOutline(): Vec2[] {
  // x = lateral, y = forward (rotated flat): three forward talons and a back spur
  return [[0, -0.14], [0.2, 0.2], [0.07, 0.08], [0.03, 0.27], [-0.03, 0.27], [-0.07, 0.08], [-0.2, 0.2]];
}

// The owner-approved art progression intentionally differs from the reference
// game's Phoenix/Poltriumph palette. These are editable art assets, not gameplay.
function goldenChickenV3Presets(): TemplatePreset[] {
  return [
    { id: 'golden_chicken_phase1', name: 'Phase 1 - Gilded Champion',
      description: 'Proud round golden rooster; compact folded wings, red crest and six-point sun seal.',
      params: { phase: 1 }, materials: () => goldenChickenV3.materials() },
    { id: 'golden_chicken_phase2', name: 'Phase 2 - Armored Bruiser',
      description: 'Broader, lower battle stance; hammered bronze breastplate, shoulder guards and healed eye scar.',
      params: { phase: 2, bodyWidth: 1.3, bodyHeight: 0.88, chestPuff: 0.8, headSize: 1.08, legLength: 0.8,
        wingSize: 1.12, wingLift: 0.25, tailHeight: 0.8, tailSpread: 1.3, crestHeight: 0.85, fierceness: 0.9, halo: 0 },
      materials: () => {
        const m = goldenChickenV3.materials();
        m.gold.color = [0.74, 0.43, 0.1]; m.goldLight.color = [0.95, 0.72, 0.28]; m.goldDeep.color = [0.29, 0.17, 0.09];
        m.goldDeep.roughness = 0.38; m.goldDeep.metalness = 0.65; m.crest.color = [0.66, 0.09, 0.055];
        return m;
      } },
    { id: 'golden_chicken_phase3', name: 'Phase 3 - Blazing Sovereign',
      description: 'Tall solar crown, expanded flame wings and sweeping tail; same gold face, hooked beak and talons.',
      params: { phase: 3, bodyWidth: 0.9, bodyHeight: 1.14, chestPuff: 0.7, crestHeight: 1.75, headSize: 1.06,
        wingSize: 1.6, wingLift: 1, tailHeight: 1.65, tailSpread: 1.2, haloSize: 1.5, fierceness: 1 },
      materials: () => {
        const m = goldenChickenV3.materials();
        m.gold.color = [1, 0.63, 0.08]; m.goldLight.color = [1, 0.9, 0.48]; m.goldDeep.color = [0.92, 0.23, 0.025];
        m.crest.color = [1, 0.32, 0.035]; m.halo.color = [1, 0.84, 0.3]; m.iris.color = [0.62, 0.07, 0.02];
        return m;
      } },
  ];
}
