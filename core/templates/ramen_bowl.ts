// Ramen bowl prop: two-tone ceramic bowl, broth, noodles, chashu, egg,
// narutomaki, nori and chopsticks. The Milestone 2 export-proof prop.
import type { Vec2, Vec3 } from '../geom';
import { P, T, mat, type Template } from './types';

export const ramenBowl: Template = {
  id: 'ramen_bowl', version: 1, name: 'Ramen bowl', category: 'prop', backend: 'procedural-template',
  description: 'Stylized ceramic ramen bowl with toppings.',
  defaults: { radius: 1, depth: 1, flare: 1, noodles: 5, egg: 1, chashu: 1, naruto: 1, nori: 1, chopsticks: 1, detail: 1 },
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
  aliases: { bowl: ['bowl', 'outside', 'exterior'], bowl_inner: ['inside', 'interior', 'glaze'], broth: ['broth', 'soup'], noodle: ['noodle', 'noodles'], egg: ['egg'], chashu: ['chashu', 'pork', 'meat'], naruto: ['naruto', 'fishcake'], nori: ['nori', 'seaweed'], chopstick: ['chopstick', 'chopsticks'] },
  materials: () => ({
    ceramic: mat('ceramic', 'Glazed ceramic (outer)', [0.68, 0.12, 0.10], { roughness: 0.35 }),
    glaze: mat('glaze', 'Cream glaze (inner)', [0.93, 0.89, 0.80], { roughness: 0.3 }),
    broth: mat('broth', 'Tonkotsu broth', [0.86, 0.62, 0.32], { roughness: 0.2 }),
    noodle: mat('noodle', 'Noodles', [0.98, 0.86, 0.50], { roughness: 0.6 }),
    eggWhite: mat('eggWhite', 'Egg white', [0.98, 0.96, 0.90], { roughness: 0.5 }),
    yolk: mat('yolk', 'Jammy yolk', [1.0, 0.58, 0.10], { roughness: 0.4 }),
    chashu: mat('chashu', 'Chashu', [0.70, 0.40, 0.28], { roughness: 0.7 }),
    naruto: mat('naruto', 'Narutomaki', [0.97, 0.94, 0.92], { roughness: 0.6 }),
    narutoSwirl: mat('narutoSwirl', 'Naruto swirl', [0.92, 0.36, 0.52], { roughness: 0.6 }),
    nori: mat('nori', 'Nori', [0.08, 0.13, 0.10], { roughness: 0.9 }),
    wood: mat('wood', 'Chopstick wood', [0.72, 0.52, 0.30], { texture: 'wood', roughness: 0.8 }),
  }),
  build: (p) => {
    const d = p.detail ?? 1; const seg = Math.max(6, Math.round(12 * d));
    const R = 0.42 * p.radius, H = 0.34 * p.depth, fl = p.flare;
    const outer: Vec2[] = [[0, 0], [R * 0.42, 0], [R * 0.48, 0.04 * p.depth], [R * 0.75 * fl, H * 0.45], [R * 0.95 * fl, H * 0.88], [R * fl, H]];
    const inner: Vec2[] = [[R * fl, H], [R * 0.93 * fl, H], [R * 0.86 * fl, H * 0.8], [R * 0.62 * fl, H * 0.4], [R * 0.3, H * 0.2], [0, H * 0.18]];
    const brothY = H * 0.78, brothR = R * 0.88 * fl;
    const parts = [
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
  },
};

function swirl(): Vec2[] {
  // a pinwheel blob (single polygon, no holes) that reads as the naruto swirl from above
  const out: Vec2[] = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const r = i % 3 === 0 ? 0.05 : 0.028; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return out;
}
