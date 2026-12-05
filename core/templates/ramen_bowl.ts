// Ramen bowl prop (v2): stepped ceramic donburi with gold rim stripe, glossy
// tonkotsu broth, sculpted noodle waves, braised chashu, jammy ajitama egg,
// narutomaki swirl, toasted nori sheets, green scallions and bamboo chopsticks.
// v2 fits cleanly under the 900-vertex prop budget while doubling visual detail;
// v1 documents continue to resolve bit-identically.
import type { Vec2, Vec3 } from '../geom';
import { polygon } from '../geom';
import type { PartDoc } from '../doc';
import { P, T, mat, type Template } from './types';

export const ramenBowl: Template = {
  id: 'ramen_bowl', version: 6, name: 'Ramen bowl', category: 'prop', backend: 'procedural-template',
  description: 'Stylized ceramic ramen donburi with rich toppings and chopsticks (v2 budget-tuned).',
  defaults: { radius: 1, depth: 1, flare: 1, noodles: 5, egg: 1, chashu: 2, naruto: 1, nori: 1, chopsticks: 1, detail: 1 },
  params: [
    { key: 'radius', label: 'Bowl radius', min: 0.5, max: 2, group: 'Bowl', synonyms: ['bowl', 'size', 'radius', 'wide', 'big'] },
    { key: 'depth', label: 'Bowl depth', min: 0.6, max: 1.6, group: 'Bowl', synonyms: ['depth', 'deep', 'tall'] },
    { key: 'flare', label: 'Rim flare', min: 0.6, max: 1.4, group: 'Bowl', synonyms: ['flare', 'rim'] },
    { key: 'noodles', label: 'Noodle strands', min: 0, max: 9, step: 1, group: 'Toppings', synonyms: ['noodle', 'noodles'] },
    { key: 'egg', label: 'Egg (0/1)', min: 0, max: 1, step: 1, group: 'Toppings', synonyms: ['egg', 'tamago'] },
    { key: 'chashu', label: 'Chashu slices', min: 0, max: 3, step: 1, group: 'Toppings', synonyms: ['chashu', 'pork'] },
    { key: 'naruto', label: 'Narutomaki (0/1)', min: 0, max: 1, step: 1, group: 'Toppings', synonyms: ['naruto', 'narutomaki', 'fishcake'] },
    { key: 'nori', label: 'Nori (0/1)', min: 0, max: 1, step: 1, group: 'Toppings', synonyms: ['nori', 'seaweed'] },
    { key: 'chopsticks', label: 'Chopsticks (0/1)', min: 0, max: 1, step: 1, group: 'Toppings', synonyms: ['chopstick', 'chopsticks'] },
    { key: 'detail', label: 'Detail', min: 0.5, max: 1.5, group: 'Export', synonyms: ['detail', 'resolution', 'smoothness'] },
  ],
  aliases: { bowl: ['bowl', 'outside', 'exterior'], bowl_inner: ['inside', 'interior', 'glaze'], broth: ['broth', 'soup'], noodle: ['noodle', 'noodles'], egg: ['egg'], chashu: ['chashu', 'pork', 'meat'], naruto: ['naruto', 'fishcake'], nori: ['nori', 'seaweed'], scallion: ['scallion', 'green onion', 'negi'], chopstick: ['chopstick', 'chopsticks'] },
  materials: () => ({
    ceramic: mat('ceramic', 'Glazed ceramic (outer)', [0.70, 0.11, 0.09], { roughness: 0.22, texture: 'glass' }),
    rimGold: mat('rimGold', 'Gold rim accent', [0.95, 0.75, 0.24], { roughness: 0.20, metalness: 0.72, texture: 'metal' }),
    glaze: mat('glaze', 'Cream glaze (inner)', [0.95, 0.91, 0.83], { roughness: 0.20, texture: 'glass' }),
    broth: mat('broth', 'Tonkotsu broth', [0.88, 0.64, 0.30], { roughness: 0.14, texture: 'glass' }),
    noodle: mat('noodle', 'Noodles', [0.98, 0.86, 0.48], { roughness: 0.55 }),
    eggWhite: mat('eggWhite', 'Egg white', [0.98, 0.96, 0.90], { roughness: 0.45 }),
    yolk: mat('yolk', 'Jammy yolk', [1.0, 0.55, 0.08], { roughness: 0.32 }),
    chashu: mat('chashu', 'Chashu', [0.64, 0.34, 0.22], { roughness: 0.62 }),
    naruto: mat('naruto', 'Narutomaki', [0.98, 0.95, 0.93], { roughness: 0.55 }),
    narutoSwirl: mat('narutoSwirl', 'Naruto swirl', [0.94, 0.34, 0.52], { roughness: 0.55 }),
    nori: mat('nori', 'Nori', [0.06, 0.11, 0.08], { roughness: 0.88 }),
    scallion: mat('scallion', 'Scallion (negi)', [0.22, 0.68, 0.20], { roughness: 0.50, texture: 'foliage' }),
    wood: mat('wood', 'Chopstick wood', [0.74, 0.54, 0.30], { texture: 'wood', roughness: 0.75 }),
  }),
  build: (p) => {
    if (p.__templateVersion !== undefined && p.__templateVersion < 2) return buildV1(p);
    const d = p.detail ?? 1; const isV4 = (p.__templateVersion ?? 6) >= 4;
    const isV5 = (p.__templateVersion ?? 6) >= 5;
    const isV6 = (p.__templateVersion ?? 6) >= 6;
    const seg = Math.max(6, Math.round((isV6 ? 40 : isV5 ? 28 : isV4 ? 16 : 8) * d));
    const R = 0.42 * p.radius, H = 0.34 * p.depth, fl = p.flare;
    // Lean stepped ceramic donburi profile (outer + inner glaze + gold rim accent)
    const outer: Vec2[] = [[R * 0.42, 0], [R * 0.48, 0.045 * p.depth], [R * 0.78 * fl, H * 0.48], [R * fl, H]];
    const inner: Vec2[] = [[R * fl, H], [R * 0.91 * fl, H * 0.92], [R * 0.66 * fl, H * 0.45]];
    const brothY = H * 0.78, brothR = R * 0.88 * fl;
    const parts: PartDoc[] = [
      P('bowl', 'Bowl (outer)', 'lathe', { profile: outer, segments: seg, capBottom: true }, T(), 'ceramic', { smoothAngle: 55 }),
      P('bowl_inner', 'Bowl (inner glaze)', 'lathe', { profile: inner, segments: seg }, T(), 'glaze', { smoothAngle: 55 }),
      P('bowl_rim', 'Gold rim band', 'lathe', { profile: [[R * 1.005 * fl, H * 0.95], [R * 1.01 * fl, H * 1.005]], segments: seg }, T(), 'rimGold', { smoothAngle: 55 }),
      P('broth', 'Broth', 'plate', { outline: polygon(seg, brothR, brothR) }, T([0, brothY, 0], [-90, 0, 0]), 'broth', { smoothAngle: 0 }),
    ];
    // Sculpted wavy golden noodle nest
    const n = Math.min(6, Math.round(p.noodles));
    for (let i = 0; i < n; i++) {
      const a = -0.75 + (1.5 * i) / Math.max(1, n - 1 || 1);
      const path: Vec3[] = [];
      const nSteps = isV6 ? 8 : isV5 ? 6 : isV4 ? 4 : 2;
      for (let k = 0; k <= nSteps; k++) {
        const t = k / nSteps; const x = (t - 0.5) * brothR * 1.32;
        path.push([x, brothY + 0.026 + 0.016 * Math.sin(t * 7.5 + i), a * brothR * 0.24 + 0.032 * Math.sin(t * 6 + i * 1.7) + 0.04]);
      }
      parts.push(P(`noodle_${i}`, `Noodle ${i + 1}`, 'tube', { path, radii: [0.022], sides: isV6 ? 8 : isV5 ? 6 : isV4 ? 5 : 3, subdiv: 1, capStart: false, capEnd: false }, T(), 'noodle', { smoothAngle: 75, role: 'noodle' }));
    }
    // Half-boiled ajitama egg + domed glossy yolk
    if (p.egg >= 0.5) {
      parts.push(P('egg', 'Egg half', 'blob', { rx: 0.095, ry: 0.036, rz: 0.12, lat: isV6 ? 14 : isV5 ? 9 : isV4 ? 6 : 3, lon: isV6 ? 24 : isV5 ? 16 : isV4 ? 12 : 4 }, T([R * 0.36, brothY + 0.022, R * 0.30], [0, 28, 8]), 'eggWhite', { role: 'egg' }));
      parts.push(P('yolk', 'Yolk', 'blob', { rx: 0.05, ry: 0.024, rz: 0.06, lat: isV6 ? 10 : isV5 ? 7 : isV4 ? 5 : 3, lon: isV6 ? 20 : isV5 ? 14 : isV4 ? 10 : 4 }, T([R * 0.36, brothY + 0.046, R * 0.30], [0, 28, 8]), 'yolk', { role: 'egg' }));
    }
    // Layered braised chashu slices
    for (let i = 0; i < Math.round(p.chashu); i++) {
      parts.push(P(`chashu_${i}`, `Chashu ${i + 1}`, 'cylinder', { rTop: 0.125, rBottom: 0.125, h: 0.028, segments: isV6 ? 28 : isV5 ? 20 : isV4 ? 14 : 5 }, T([-R * 0.34 + i * 0.09, brothY + 0.044 + i * 0.018, -R * 0.14 + i * 0.06], [56 - i * 10, 16 * i, 0]), 'chashu', { smoothAngle: 0, role: 'chashu' }));
    }
    // Narutomaki with crisp pink pinwheel swirl
    if (p.naruto >= 0.5) {
      parts.push(P('naruto', 'Narutomaki', 'cylinder', { rTop: 0.075, rBottom: 0.075, h: 0.024, segments: isV6 ? 28 : isV5 ? 20 : isV4 ? 14 : 6 }, T([R * 0.06, brothY + 0.03, R * 0.48], [8, 0, 0]), 'naruto', { smoothAngle: 0, role: 'naruto' }));
      parts.push(P('naruto_swirl', 'Naruto swirl', 'plate', { outline: swirl() }, T([R * 0.06, brothY + 0.044, R * 0.48], [-90 + 8, 0, 0]), 'narutoSwirl', { smoothAngle: 0, role: 'naruto' }));
    }
    // Dual angled crispy toasted nori sheets
    if (p.nori >= 0.5) {
      parts.push(P('nori', 'Nori (left)', 'plate', { outline: [[-0.105, -0.125], [0.105, -0.125], [0.105, 0.125], [-0.105, 0.125]] as Vec2[] }, T([-R * 0.14, brothY + 0.105, -R * 0.58], [-15, 14, -6]), 'nori', { smoothAngle: 0, role: 'nori' }));
      parts.push(P('nori_2', 'Nori (right)', 'plate', { outline: [[-0.095, -0.115], [0.095, -0.115], [0.095, 0.115], [-0.095, 0.115]] as Vec2[] }, T([R * 0.12, brothY + 0.095, -R * 0.60], [-18, -12, 8]), 'nori', { smoothAngle: 0, role: 'nori' }));
    }
    // Fresh green scallion garnish rings
    for (const [i, sx, sz] of [[0, -0.05, 0.12], [1, 0.08, -0.06], [2, -0.14, 0.26]] as const) {
      parts.push(isV5 ? P(`scallion_${i}`, `Scallion ${i + 1}`, 'lathe', { profile: [[0.030, 0], [0.032, 0.014], [0.022, 0.014]], segments: isV6 ? 16 : 10 }, T([sx * R, brothY + 0.020, sz * R], [4, i * 40, 0]), 'scallion', { smoothAngle: 55, role: 'scallion' }) : P(`scallion_${i}`, `Scallion ${i + 1}`, 'plate', { outline: polygon(5, 0.032, 0.032) }, T([sx * R, brothY + 0.026, sz * R], [-88, i * 40, 0]), 'scallion', { smoothAngle: 0, role: 'scallion' }));
    }
    // Tapered wooden chopsticks
    if (p.chopsticks >= 0.5) {
      const y = H + 0.028;
      parts.push(P('chopstick_a', 'Chopstick', 'tube', { path: [[-R * 1.18, y, -0.045], [R * 1.28, y + 0.02, 0.035]], radii: [0.017, 0.009], sides: isV6 ? 16 : isV5 ? 12 : isV4 ? 8 : 4 }, T(), 'wood', { smoothAngle: 0, role: 'chopstick' }));
      parts.push(P('chopstick_b', 'Chopstick', 'tube', { path: [[-R * 1.18, y, 0.055], [R * 1.28, y + 0.02, 0.095]], radii: [0.017, 0.009], sides: isV6 ? 16 : isV5 ? 12 : isV4 ? 8 : 4 }, T(), 'wood', { smoothAngle: 0, role: 'chopstick' }));
    }
    if ((p.__templateVersion ?? 3) >= 3) {
      for (const part of parts) {
        if (part.id === 'bowl') part.shade = { min: 0.62, max: 1.0 };
        else if (part.id === 'bowl_inner') part.shade = { min: 0.72, max: 1.0 };
        else if (part.id === 'broth') part.shade = { min: 0.86, max: 1.0 };
        else part.shade = { min: 0.76, max: 1.0 };
      }
    }
    return parts;
  },
};

function buildV1(p: Record<string, any>): PartDoc[] {
  const d = p.detail ?? 1; const seg = Math.max(6, Math.round(12 * d));
  const R = 0.42 * p.radius, H = 0.34 * p.depth, fl = p.flare;
  const outer: Vec2[] = [[0, 0], [R * 0.42, 0], [R * 0.48, 0.04 * p.depth], [R * 0.75 * fl, H * 0.45], [R * 0.95 * fl, H * 0.88], [R * fl, H]];
  const inner: Vec2[] = [[R * fl, H], [R * 0.93 * fl, H], [R * 0.86 * fl, H * 0.8], [R * 0.62 * fl, H * 0.4], [R * 0.3, H * 0.2], [0, H * 0.18]];
  const brothY = H * 0.78, brothR = R * 0.88 * fl;
  const parts: PartDoc[] = [
    P('bowl', 'Bowl (outer)', 'lathe', { profile: outer, segments: seg, capBottom: false }, T(), 'ceramic', { smoothAngle: 50 }),
    P('bowl_inner', 'Bowl (inner glaze)', 'lathe', { profile: inner, segments: seg }, T(), 'glaze', { smoothAngle: 50 }),
    P('broth', 'Broth', 'cylinder', { rTop: brothR, rBottom: brothR * 0.95, h: 0.02, segments: seg }, T([0, brothY, 0]), 'broth', { smoothAngle: 0 }),
  ];
  const n = Math.round(p.noodles);
  for (let i = 0; i < n; i++) {
    const a = -0.9 + (1.8 * i) / Math.max(1, n - 1 || 1);
    const path: Vec3[] = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5; const x = (t - 0.5) * brothR * 1.4;
      path.push([x, brothY + 0.018 + 0.012 * Math.sin(t * 9 + i), a * brothR * 0.25 + 0.03 * Math.sin(t * 7 + i * 1.7) + 0.05]);
    }
    parts.push(P(`noodle_${i}`, `Noodle ${i + 1}`, 'tube', { path, radii: [0.016], sides: 3, subdiv: 1 }, T(), 'noodle', { smoothAngle: 70, role: 'noodle' }));
  }
  if (p.egg >= 0.5) {
    parts.push(P('egg', 'Egg half', 'blob', { rx: 0.085, ry: 0.035, rz: 0.11, lat: 4, lon: 8 }, T([R * 0.38, brothY + 0.02, R * 0.32], [0, 30, 10]), 'eggWhite', { role: 'egg' }));
    parts.push(P('yolk', 'Yolk', 'blob', { rx: 0.045, ry: 0.02, rz: 0.055, lat: 3, lon: 6 }, T([R * 0.38, brothY + 0.045, R * 0.32], [0, 30, 10]), 'yolk', { role: 'egg' }));
  }
  for (let i = 0; i < Math.round(p.chashu); i++) {
    parts.push(P(`chashu_${i}`, `Chashu ${i + 1}`, 'cylinder', { rTop: 0.12, rBottom: 0.12, h: 0.03, segments: 9 }, T([-R * 0.35 + i * 0.07, brothY + 0.035 + i * 0.02, -R * 0.15 + i * 0.05], [70 - i * 8, 20 * i, 0]), 'chashu', { smoothAngle: 0, role: 'chashu' }));
  }
  if (p.naruto >= 0.5) {
    parts.push(P('naruto', 'Narutomaki', 'cylinder', { rTop: 0.07, rBottom: 0.07, h: 0.025, segments: 10 }, T([R * 0.05, brothY + 0.03, R * 0.5], [8, 0, 0]), 'naruto', { smoothAngle: 0, role: 'naruto' }));
    parts.push(P('naruto_swirl', 'Naruto swirl', 'plate', { outline: swirl() }, T([R * 0.05, brothY + 0.0445, R * 0.5], [-90 + 8, 0, 0]), 'narutoSwirl', { smoothAngle: 0, role: 'naruto' }));
  }
  if (p.nori >= 0.5) parts.push(P('nori', 'Nori', 'box', { w: 0.22, h: 0.26, d: 0.008 }, T([-R * 0.05, brothY + 0.1, -R * 0.62], [-12, 0, 0]), 'nori', { smoothAngle: 0, role: 'nori' }));
  if (p.chopsticks >= 0.5) {
    const y = H + 0.03;
    parts.push(P('chopstick_a', 'Chopstick', 'tube', { path: [[-R * 1.15, y, -0.05], [R * 1.25, y + 0.02, 0.04]], radii: [0.016, 0.009], sides: 5 }, T(), 'wood', { smoothAngle: 0, role: 'chopstick' }));
    parts.push(P('chopstick_b', 'Chopstick', 'tube', { path: [[-R * 1.15, y, 0.06], [R * 1.25, y + 0.02, 0.1]], radii: [0.016, 0.009], sides: 5 }, T(), 'wood', { smoothAngle: 0, role: 'chopstick' }));
  }
  return parts;
}

function swirl(): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = i % 2 === 0 ? 0.05 : 0.028; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return out;
}
