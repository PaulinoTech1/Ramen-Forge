// Anime player template (v3): stylized continuous-body anime figure shared by
// all twelve fixed Ramen Time players (gameplay/players.h kPlayerIdentities).
// v3 overhaul: matched pelvis/torso seam (no hem zig-zag), sculpted sneakers
// with contrasting soles, tailored jacket collar, wrapped waist-sash apron,
// sculpted nose & ears, refined almond anime eyes, zero-clipping cap fit,
// dished 3D utensils and ponytail tie — all within the 1,500-vertex budget.
// v1/v2 documents continue to resolve bit-identically via anime_player_v2.ts.
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { IndexedMesh, Vec2, Vec3 } from '../geom';
import { emptyMesh, polygon } from '../geom';
import { curvedPanel, sculptedAnimeHead, sculptedAnimeHeadHigh, sculptedAnimeHeadUltra, sculptedAnimeHeadConsole, sculptedHairLock, sculptedHand, sculptedSneakerHigh, sculptedSneakerSoleHigh, sculptedSneakerUltra, sculptedSneakerSoleUltra, sculptedSneakerConsole, sculptedSneakerSoleConsole } from '../sculpt';
import type { MaterialDoc, PartDoc } from '../doc';
import { P, T, mat, type ParamSpec, type Template } from './types';
import type { Pose } from '../anim';
import { buildPlayerV2 } from './anime_player_v2';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const vadd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vscale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Two-bone IK: joint position for root -> target with bone lengths a, b, bending toward pole. */
export function ik2(root: Vec3, target: Vec3, a: number, b: number, pole: Vec3): { joint: Vec3; end: Vec3 } {
  let d = vsub(target, root); let len = Math.hypot(d[0], d[1], d[2]);
  const maxLen = (a + b) * 0.999, minLen = Math.abs(a - b) + 1e-4;
  if (len < 1e-6) { d = [0, -1, 0]; len = minLen; }
  const u = vscale(d, 1 / len); const L = Math.min(maxLen, Math.max(minLen, len));
  const end = vadd(root, vscale(u, L));
  const along = (a * a - b * b + L * L) / (2 * L); const h = Math.sqrt(Math.max(0, a * a - along * along));
  let w = vsub(pole, vscale(u, vdot(pole, u))); if (Math.hypot(w[0], w[1], w[2]) < 1e-6) w = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; w = vnorm(w);
  return { joint: vadd(vadd(root, vscale(u, along)), vscale(w, h)), end };
}

const RAD = Math.PI / 180;
/** Full 3D Euler XYZ rotation of a part about a pivot (supports lean + twist + roll + headYaw/headRoll). */
function rotatePart3(part: PartDoc, pivot: Vec3, angles: Vec3) {
  if (angles.every(x => Math.abs(x) < 1e-6)) return;
  const m = new Matrix4().compose(
    new Vector3(...part.transform.t),
    new Quaternion().setFromEuler(new Euler(part.transform.r[0] * RAD, part.transform.r[1] * RAD, part.transform.r[2] * RAD)),
    new Vector3(...part.transform.s),
  );
  const r = new Matrix4()
    .makeTranslation(pivot[0], pivot[1], pivot[2])
    .multiply(new Matrix4().makeRotationFromEuler(new Euler(angles[0] * RAD, angles[1] * RAD, angles[2] * RAD)))
    .multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
  m.premultiply(r);
  const t = new Vector3(), q = new Quaternion(), sc = new Vector3();
  m.decompose(t, q, sc);
  const e = new Euler().setFromQuaternion(q);
  part.transform = { t: t.toArray() as Vec3, r: [e.x / RAD, e.y / RAD, e.z / RAD], s: sc.toArray() as Vec3 };
}
function rotatePoint3(pt: Vec3, pivot: Vec3, angles: Vec3): Vec3 {
  if (angles.every(x => Math.abs(x) < 1e-6)) return pt;
  const v = new Vector3(pt[0] - pivot[0], pt[1] - pivot[1], pt[2] - pivot[2]);
  v.applyEuler(new Euler(angles[0] * RAD, angles[1] * RAD, angles[2] * RAD));
  return [pivot[0] + v.x, pivot[1] + v.y, pivot[2] + v.z];
}
/** Volume-preserving squash & stretch anchored at y = 0 so sneakers never clip underground. */
function applyPlayerSquash(parts: PartDoc[], sq: number) {
  if (Math.abs(sq) < 1e-5) return;
  const sy = 1 + sq, sxz = 1 / Math.sqrt(Math.max(0.4, sy));
  for (const part of parts) {
    if (part.kind === 'tube') {
      part.params = {
        ...part.params,
        path: (part.params.path as Vec3[]).map(([x, y, z]) => [x * sxz, y * sy, z * sxz] as Vec3),
        radii: (part.params.radii as number[]).map(r => r * sxz),
      };
      part.transform = { ...part.transform, t: [part.transform.t[0] * sxz, part.transform.t[1] * sy, part.transform.t[2] * sxz] };
    } else if (part.kind === 'lathe') {
      part.params = { ...part.params, profile: (part.params.profile as Vec2[]).map(([r, y]) => [r * sxz, y * sy]) };
      part.transform = { ...part.transform, t: [part.transform.t[0] * sxz, part.transform.t[1] * sy, part.transform.t[2] * sxz] };
    } else {
      part.transform = {
        ...part.transform,
        t: [part.transform.t[0] * sxz, part.transform.t[1] * sy, part.transform.t[2] * sxz],
        s: [part.transform.s[0] * sxz, part.transform.s[1] * sy, part.transform.s[2] * sxz],
      };
    }
  }
}
const HEAD_IDS = /^(head|nose|ear|eye|iris|pupil|shine|shine_2|lash|brow|mouth|blush|hair|hair_back|hair_tie|bang_|side_|spike_|ponytail|headband|cap_|ribbon_)/;
const POSED_WORLD_IDS = /^(leg_|shoe_|arm_|spoon|notebook|egg)/;
type RGB = [number, number, number];

export const HAIR_STYLES = ['Spiky', 'Long', 'Ponytail', 'Short & neat'] as const;
export const HEADWEAR = ['None', 'Headband', 'Cap', 'Bandana'] as const;
export const HELD_ITEMS = ['None', 'Tasting spoon', 'Ladle', 'Notebook', 'Towel (shoulder)'] as const;

export interface PlayerPreset {
  id: string; slot: number; name: string; blurb: string;
  identity: RGB; secondary: RGB; hair: RGB; iris: RGB; band?: RGB; shoes?: RGB; pants?: RGB;
  params: Record<string, number>;
}

const mixWhite = (c: RGB, t: number): RGB => c.map(v => Math.round((v + (1 - v) * t) * 1000) / 1000) as RGB;
const darker = (c: RGB, t: number): RGB => c.map(v => Math.round(v * (1 - t) * 1000) / 1000) as RGB;

export const PLAYER_PRESETS: PlayerPreset[] = [
  { id: 'june', slot: 0, name: 'June', blurb: 'the regular, first in every morning', identity: [0.2, 0.68, 0.95], secondary: [0.92, 0.94, 0.98], hair: [0.12, 0.13, 0.24], iris: [0.16, 0.55, 0.95], band: [0.1, 0.42, 0.85], params: { hairStyle: 0, headwear: 1, heldItem: 1, build: 0.4 } },
  { id: 'theo', slot: 1, name: 'Theo', blurb: "the night-shift cook's kid, here after close", identity: [1, 0.52, 0.18], secondary: [1, 0.85, 0.6], hair: [0.32, 0.18, 0.1], iris: [0.45, 0.28, 0.12], params: { hairStyle: 3, headwear: 2, heldItem: 4, build: 0.15, smile: 0.9 } },
  { id: 'wren', slot: 2, name: 'Wren', blurb: 'the student, debating ramen between classes', identity: [0.7, 0.4, 0.9], secondary: [0.85, 0.75, 1], hair: [0.36, 0.2, 0.52], iris: [0.5, 0.3, 0.75], params: { hairStyle: 1, headwear: 0, heldItem: 3, build: 0.7, smile: 0.5 } },
  { id: 'sol', slot: 3, name: 'Sol', blurb: 'the night owl, last bowl before 2:13 AM', identity: [0.3, 0.82, 0.5], secondary: [0.8, 1, 0.85], hair: [0.08, 0.08, 0.1], iris: [0.2, 0.6, 0.35], params: { hairStyle: 0, headwear: 3, heldItem: 2, build: 0.3, hairSpikiness: 0.7, smile: 0.4 } },
  { id: 'noor', slot: 4, name: 'Noor', blurb: 'the late-night ramen courier, lantern lit', identity: [0.92, 0.92, 0.88], secondary: [0.968, 0.968, 0.952], hair: [0.1, 0.07, 0.06], iris: [0.35, 0.22, 0.12], params: { hairStyle: 2, headwear: 2, heldItem: 0, build: 0.65 } },
  { id: 'pax', slot: 5, name: 'Pax', blurb: 'the amateur broth engineer, always measuring', identity: [0.05, 0.55, 0.55], secondary: [0.62, 0.82, 0.82], hair: [0.55, 0.4, 0.22], iris: [0.1, 0.45, 0.45], params: { hairStyle: 3, headwear: 1, heldItem: 2, build: 0.25, headbandTails: 0.6 } },
  { id: 'ember', slot: 6, name: 'Ember', blurb: 'the Worcester art-scene regular, first to the pop-up', identity: [0.9, 0.15, 0.2], secondary: [0.96, 0.66, 0.68], hair: [0.75, 0.22, 0.12], iris: [0.6, 0.12, 0.15], params: { hairStyle: 2, headwear: 0, heldItem: 0, build: 0.8, energy: 1, smile: 1 } },
  { id: 'nori', slot: 7, name: 'Nori', blurb: 'the skeptical culinary student, grading every bowl', identity: [0.12, 0.42, 0.28], secondary: [0.648, 0.768, 0.712], hair: [0.06, 0.06, 0.07], iris: [0.15, 0.35, 0.22], params: { hairStyle: 3, headwear: 3, heldItem: 3, build: 0.35, smile: 0.1 } },
  { id: 'ciel', slot: 8, name: 'Ciel', blurb: 'the observant market wanderer, notebook in hand', identity: [0.62, 0.86, 1], secondary: [0.848, 0.944, 1], hair: [0.88, 0.86, 0.8], iris: [0.3, 0.6, 0.9], params: { hairStyle: 1, headwear: 0, heldItem: 3, build: 0.55, smile: 0.4 } },
  { id: 'lou', slot: 9, name: 'Lou', blurb: 'the enthusiastic ramen reviewer, five stars pending', identity: [0.9, 0.3, 0.6], secondary: [0.96, 0.72, 0.84], hair: [0.95, 0.78, 0.35], iris: [0.65, 0.25, 0.5], params: { hairStyle: 2, headwear: 1, heldItem: 1, build: 0.6, smile: 1, headbandTails: 0.4 } },
  { id: 'inez', slot: 10, name: 'Inez', blurb: 'the quiet neighborhood regular, same stool daily', identity: [0.55, 0.38, 0.2], secondary: [0.82, 0.752, 0.68], hair: [0.2, 0.12, 0.08], iris: [0.35, 0.22, 0.1], params: { hairStyle: 1, headwear: 0, heldItem: 0, build: 0.5, energy: 0.2, smile: 0.35 } },
  { id: 'reed', slot: 11, name: 'Reed', blurb: 'the experimental home chef, broth as hypothesis', identity: [0.6, 0.9, 0.25], secondary: [0.84, 0.96, 0.7], hair: [0.25, 0.42, 0.18], iris: [0.35, 0.6, 0.2], params: { hairStyle: 0, headwear: 0, heldItem: 2, build: 0.2, hairSpikiness: 1.4 } },
];

/** Materials for a preset (ids are shared by every preset, so overrides keep working). */
export function playerMaterials(pr: PlayerPreset): Record<string, MaterialDoc> {
  return {
    skin: mat('skin', 'Skin', [0.99, 0.82, 0.70], { roughness: 0.68 }),
    hair: mat('hair', `Hair (${pr.name})`, pr.hair, { roughness: 0.42 }),
    identity: mat('identity', `${pr.name} identity colour`, pr.identity, { roughness: 0.72 }),
    collar: mat('collar', 'Jacket collar / trim', darker(pr.identity, 0.32), { roughness: 0.68 }),
    band: mat('band', 'Headwear', pr.band ?? darker(pr.identity, 0.3), { roughness: 0.58 }),
    apron: mat('apron', 'Apron (secondary colour)', pr.secondary, { roughness: 0.85 }),
    emblem: mat('emblem', 'Apron emblem', [1.0, 0.6, 0.18], { roughness: 0.55 }),
    pants: mat('pants', 'Pants', pr.pants ?? [0.1, 0.13, 0.18], { roughness: 0.88 }),
    shoes: mat('shoes', 'Sneakers', pr.shoes ?? [0.9, 0.28, 0.24], { roughness: 0.52 }),
    sole: mat('sole', 'Sneaker sole', [0.96, 0.96, 0.94], { roughness: 0.78 }),
    eyeWhite: mat('eyeWhite', 'Eye white', [0.99, 0.99, 0.98], { roughness: 0.35 }),
    iris: mat('iris', 'Iris', pr.iris, { roughness: 0.18, texture: 'glass' }),
    pupil: mat('pupil', 'Pupil / lashes', [0.06, 0.06, 0.12], { roughness: 0.45 }),
    shine: mat('shine', 'Eye shine', [1, 1, 1], { roughness: 0.15 }),
    mouth: mat('mouth', 'Mouth', [0.68, 0.22, 0.24], { roughness: 0.55 }),
    blush: mat('blush', 'Blush', [1.0, 0.55, 0.6], { roughness: 0.8 }),
    steel: mat('steel', 'Utensil steel', [0.82, 0.85, 0.90], { roughness: 0.20, metalness: 0.88, texture: 'metal' }),
    prop: mat('prop', 'Held prop', mixWhite(pr.identity, 0.75), { roughness: 0.75 }),
    egg: mat('egg', 'Egg', [0.98, 0.91, 0.74], { roughness: 0.55 }),
  };
}

const BASE_DEFAULTS: Record<string, number> = {
  height: 1, headSize: 1.15, build: 0.4, shoulderWidth: 1, legLength: 0.9,
  eyeSize: 1, smile: 0.7, blush: 1, hairStyle: 0, hairSpikiness: 1, hairVolume: 1, bangs: 1,
  headwear: 1, headbandTails: 1, apron: 1, heldItem: 1, energy: 1, stride: 0.5, detail: 1,
};
export const presetParams = (pr: PlayerPreset) => ({ ...BASE_DEFAULTS, ...pr.params });

const PARAMS: ParamSpec[] = [
  { key: 'height', label: 'Height', min: 0.85, max: 1.15, group: 'Proportions', synonyms: ['height', 'tall', 'taller', 'shorter'] },
  { key: 'headSize', label: 'Head size', min: 0.8, max: 1.3, group: 'Proportions', synonyms: ['head', 'head size', 'chibi'] },
  { key: 'build', label: 'Build (broad ↔ curvy)', min: 0, max: 1, group: 'Proportions', synonyms: ['build', 'feminine', 'curvy', 'hips'], downWords: ['masculine', 'broad', 'boxy'] },
  { key: 'shoulderWidth', label: 'Shoulder width', min: 0.8, max: 1.3, group: 'Proportions', synonyms: ['shoulder', 'shoulders'] },
  { key: 'legLength', label: 'Leg length', min: 0.85, max: 1.2, group: 'Proportions', synonyms: ['leg', 'legs'] },
  { key: 'eyeSize', label: 'Eye size', min: 0.7, max: 1.4, group: 'Face', synonyms: ['eye', 'eyes'] },
  { key: 'smile', label: 'Smile', min: 0, max: 1, group: 'Face', synonyms: ['smile', 'mouth', 'happy', 'cheerful', 'grin'], downWords: ['serious', 'calm', 'neutral', 'stern'] },
  { key: 'blush', label: 'Blush (0/1)', min: 0, max: 1, step: 1, group: 'Face', synonyms: ['blush', 'cheeks'] },
  { key: 'hairStyle', label: 'Hair style', options: [...HAIR_STYLES], min: 0, max: HAIR_STYLES.length - 1, step: 1, group: 'Hair', synonyms: ['hair style', 'hairstyle'] },
  { key: 'hairSpikiness', label: 'Hair spikiness', min: 0.4, max: 1.6, group: 'Hair', synonyms: ['spiky', 'spikes', 'spikiness', 'messy'], downWords: ['neat', 'tidy', 'smooth'] },
  { key: 'hairVolume', label: 'Hair volume', min: 0.8, max: 1.3, group: 'Hair', synonyms: ['hair', 'volume', 'fluffy'] },
  { key: 'bangs', label: 'Bangs length', min: 0.5, max: 1.5, group: 'Hair', synonyms: ['bangs', 'fringe'] },
  { key: 'headwear', label: 'Headwear', options: [...HEADWEAR], min: 0, max: HEADWEAR.length - 1, step: 1, group: 'Outfit', synonyms: ['headwear', 'hat'] },
  { key: 'headbandTails', label: 'Headband tails', min: 0, max: 1.6, group: 'Outfit', synonyms: ['headband tails', 'tails', 'ribbon', 'ribbons'] },
  { key: 'apron', label: 'Apron (0/1)', min: 0, max: 1, step: 1, group: 'Outfit', synonyms: ['apron'] },
  { key: 'heldItem', label: 'Held item', options: [...HELD_ITEMS], min: 0, max: HELD_ITEMS.length - 1, step: 1, group: 'Outfit', synonyms: ['held item', 'prop', 'holding'] },
  { key: 'energy', label: 'Pose energy', min: 0, max: 1, group: 'Pose', synonyms: ['energy', 'energetic', 'lively', 'dynamic', 'pose'], downWords: ['relaxed', 'idle', 'still', 'neutral pose'] },
  { key: 'stride', label: 'Stance width', min: 0, max: 1, group: 'Pose', synonyms: ['stride', 'stance'] },
  { key: 'detail', label: 'Detail', min: 0.6, max: 1.4, group: 'Export', synonyms: ['detail', 'resolution', 'smoothness'] },
];

const ALIASES: Record<string, string[]> = {
  head: ['head', 'face shape'], hair: ['hair', 'spikes'], bangs: ['bangs', 'fringe'], headband: ['headband', 'band', 'cap', 'hat', 'bandana', 'headwear'], ribbon: ['ribbon', 'tails', 'headband tails'],
  eye: ['eye', 'eyes', 'iris'], brow: ['brow', 'brows', 'eyebrow', 'eyebrows'], mouth: ['mouth', 'smile'], blush: ['blush', 'cheeks'], nose: ['nose'], ear: ['ear', 'ears'],
  torso: ['torso', 'body', 'jacket', 'shirt', 'top'], collar: ['collar', 'neckband'], apron: ['apron'], emblem: ['emblem', 'badge', 'logo'], arm: ['arm', 'arms', 'sleeve', 'sleeves'],
  hand: ['hand', 'hands'], leg: ['leg', 'legs', 'pants', 'trousers'], shoe: ['shoe', 'shoes', 'sneakers', 'feet'], spoon: ['spoon', 'ladle', 'notebook', 'towel', 'item', 'prop'],
};

/** Sculpted stylized anime sneaker upper (12 tris = 36 engine vertices, contoured toe & heel). */
function sculptedSneakerUpper(): IndexedMesh {
  const m = emptyMesh();
  // Bottom perimeter (y=0.018 above ground, resting on sole) and sculpted upper ridge (y=0.075 at ankle, sloping to 0.042 at toe)
  const pts: [number, number, number, number, number][] = [
    // bottom ring (0..5): back-heel, out-mid, out-toe, toe-tip, in-toe, in-mid
    [0.0, 0.018, -0.095, 0.5, 0.0],
    [0.062, 0.018, -0.025, 1.0, 0.35],
    [0.056, 0.018, 0.075, 0.9, 0.8],
    [0.0, 0.02, 0.125, 0.5, 1.0],
    [-0.056, 0.018, 0.075, 0.1, 0.8],
    [-0.062, 0.018, -0.025, 0.0, 0.35],
    // top sculpted ridge (6..9): ankle-back, ankle-r, toe-vamp, ankle-l
    [0.0, 0.088, -0.068, 0.5, 0.2],
    [0.046, 0.082, -0.01, 0.8, 0.45],
    [0.0, 0.052, 0.075, 0.5, 0.82],
    [-0.046, 0.082, -0.01, 0.2, 0.45],
  ];
  for (const [x, y, z, u, v] of pts) { m.positions.push(x, y, z); m.uvs.push(u, v); }
  // Outward CCW triangles
  m.indices.push(
    0, 6, 7, 0, 7, 1, // right-heel
    1, 7, 8, 1, 8, 2, // right-side
    2, 8, 3,          // right-toe
    3, 8, 4,          // left-toe
    4, 8, 9, 4, 9, 5, // left-side
    5, 9, 6, 5, 6, 0, // left-heel
    6, 9, 7, 7, 9, 8, // top vamp & ankle cap
  );
  return m;
}

/** Crisp contrasting rubber midsole/outsole (6 tris = 18 engine vertices). */
function sculptedSneakerSole(): IndexedMesh {
  const m = emptyMesh();
  // Sleek 5-point contoured rubber midsole (30v per shoe)
  const ring: [number, number][] = [[0, -0.098], [0.065, -0.015], [0.056, 0.088], [0, 0.132], [-0.056, 0.088], [-0.065, -0.015]];
  // Use 4-sided diamond-oval midsole (24v per shoe) aligned to heel, sides, toe
  const r4: [number, number][] = [[0, -0.098], [0.066, 0.015], [0, 0.132], [-0.066, 0.015]];
  void ring;
  for (const [x, z] of r4) { m.positions.push(x, 0.0, z); m.uvs.push(0.5 + x * 4, 0.5 + z * 3); }
  for (const [x, z] of r4) { m.positions.push(x * 0.98, 0.021, z * 0.98); m.uvs.push(0.5 + x * 4, 0.5 + z * 3); }
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    m.indices.push(i, i + 4, n + 4, i, n + 4, n);
  }
  return m;
}

/** Sculpted subtle anime nose ridge (3 tris = 9 engine vertices). */
function sculptedNose(s: number): IndexedMesh {
  const m = emptyMesh();
  const pts: [number, number, number, number, number][] = [
    [0, 0.022 * s, 0, 0.5, 1],
    [-0.011 * s, -0.012 * s, 0, 0, 0],
    [0.011 * s, -0.012 * s, 0, 1, 0],
    [0, -0.006 * s, 0.022 * s, 0.5, 0.3],
  ];
  for (const [x, y, z, u, v] of pts) { m.positions.push(x, y, z); m.uvs.push(u, v); }
  m.indices.push(0, 1, 3, 0, 3, 2, 1, 2, 3);
  return m;
}

/** 3D dished spoon/ladle bowl (6 tris = 18 engine vertices). */
function dishedBowl(rx: number, rz: number, depth: number): IndexedMesh {
  const m = emptyMesh();
  m.positions.push(0, -depth, 0); m.uvs.push(0.5, 0.5);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    m.positions.push(Math.cos(a) * rx, 0, Math.sin(a) * rz);
    m.uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
  }
  for (let i = 0; i < n; i++) m.indices.push(0, 1 + i, 1 + ((i + 1) % n));
  return m;
}

/** The geometry shared by every player. Dispatches v1/v2 to frozen builder. */
export function buildPlayer(p: Record<string, any>): PartDoc[] {
  if (p.__templateVersion !== undefined && p.__templateVersion < 3) return buildPlayerV2(p);
  const isV8 = (p.__templateVersion ?? 9) >= 8;
  const isV9 = (p.__templateVersion ?? 9) >= 9;
  const d = p.detail ?? 1; const dEff = isV8 ? Math.min(d, 1.12) : d;
  const res = (n: number) => Math.max(3, Math.round(n * dEff));
  const hs = p.headSize, b = p.build, sw = p.shoulderWidth, ll = p.legLength, e = p.energy;
  const hairStyle = Math.round(p.hairStyle ?? 0), headwear = Math.round(p.headwear ?? 1), item = Math.round(p.heldItem ?? 1);
  // ---- skeleton landmarks (local units, height 1.0 before the final scale)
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
  const bodyAngles: Vec3 = pose ? [pose.lean, pose.twist ?? 0, pose.roll ?? 0] : [0, 0, 0];
  const headAngles: Vec3 = pose ? [pose.headPitch, pose.headYaw ?? 0, pose.headRoll ?? 0] : [0, 0, 0];
  const bodyToWorld = (q: Vec3): Vec3 => vadd(pose ? rotatePoint3(q, leanPivot, bodyAngles) : q, root);

  // ---- legs + sculpted sneakers with contrasting soles
  const st = p.stride;
  const isHigh = (p.__templateVersion ?? 9) >= 6;
  const isV7 = (p.__templateVersion ?? 9) >= 7;
  const shoeUpper = isV9 ? sculptedSneakerConsole() : isV8 ? sculptedSneakerUltra() : isHigh ? sculptedSneakerHigh() : sculptedSneakerUpper();
  const shoeSole = isV9 ? sculptedSneakerSoleConsole() : isV8 ? sculptedSneakerSoleUltra() : isHigh ? sculptedSneakerSoleHigh() : sculptedSneakerSole();
  for (const [side, id] of [[-1, 'leg_l'], [1, 'leg_r']] as const) {
    const fwd = side < 0 ? 0.06 * st : -0.04 * st;
    const hx = side * lerp(0.085, 0.095, b);
    let legPath: Vec3[] = [[hx * 0.85, hipY - 0.035, 0], [hx * 1.08 + side * 0.01 * st, kneeY, 0.03 + fwd], [hx * 1.1 + side * 0.02 * st, ankleY - 0.01, fwd]];
    let shoeAt: Vec3 = [hx * 1.1 + side * 0.02 * st, 0.0, fwd + 0.022];
    if (pose) {
      const off = side < 0 ? pose.footL : pose.footR;
      const hip = vadd(legPath[0], root);
      const foot = vadd(legPath[2], off);
      const thigh = Math.hypot(...vsub(legPath[1], legPath[0])), shin = Math.hypot(...vsub(legPath[2], legPath[1]));
      const s2 = ik2(hip, foot, thigh, shin, [side * 0.15, 0, 1]);
      legPath = [hip, s2.joint, s2.end];
      shoeAt = vadd(shoeAt, vsub(s2.end, [hx * 1.1 + side * 0.02 * st, ankleY - 0.01, fwd]));
    }
    add(P(id, side < 0 ? 'Left leg' : 'Right leg', 'tube', { path: legPath, radii: [lerp(0.088, 0.098, b), 0.064, 0.052], sides: res(isV9 ? 18 : isV8 ? 14 : isHigh ? 9 : 4), capStart: false, capEnd: false }, T(), 'pants', { role: 'leg', smoothAngle: 95 }));
    const shoeId = id.replace('leg', 'shoe');
    const fp = pose ? (side < 0 ? (pose.footPitchL ?? 0) : (pose.footPitchR ?? 0)) : 0;
    const fpLift = fp !== 0 ? Math.abs(Math.sin(fp * RAD)) * 0.042 : 0;
    const shoePos: Vec3 = [shoeAt[0], Math.max(0, shoeAt[1] + fpLift), shoeAt[2]];
    add(P(shoeId, side < 0 ? 'Left sneaker' : 'Right sneaker', 'custom', shoeUpper, T(shoePos, [-fp, side * -8, 0]), 'shoes', { role: 'shoe', smoothAngle: 55 }));
    add(P(id.replace('leg', 'shoe_sole'), side < 0 ? 'Left sneaker sole' : 'Right sneaker sole', 'custom', shoeSole, T(shoePos, [-fp, side * -8, 0]), 'sole', { role: 'shoe', smoothAngle: 35 }));
    if ((p.__templateVersion ?? 9) >= 4) {
      add(P(id.replace('leg', 'shoe_tongue'), side < 0 ? 'Left sneaker laces' : 'Right sneaker laces', 'plate', { outline: [[-0.022, -0.028], [0.022, -0.028], [0.018, 0.028], [-0.018, 0.028]] as Vec2[] }, T([shoePos[0], shoePos[1] + 0.068, shoePos[2] + 0.036], [-52 - fp, side * -8, 0]), 'sole', { role: 'shoe', smoothAngle: 0 }));
    }
    if (isV7) {
      const anklePt = legPath[2];
      add(P(`${id}_cuff`, side < 0 ? 'Left pant cuff' : 'Right pant cuff', 'lathe', { profile: [[0.060, -0.014], [0.062, 0.016]], segments: res(isV9 ? 16 : isV8 ? 12 : 8) }, T([anklePt[0], anklePt[1] + 0.025, anklePt[2]]), 'collar', { role: 'leg', smoothAngle: 60 }));
      add(P(id.replace('leg', 'shoe_stripe'), side < 0 ? 'Left sneaker stripe' : 'Right sneaker stripe', 'plate', { outline: [[-0.055, -0.01], [0.055, -0.004], [0.048, 0.012], [-0.052, 0.008]] as Vec2[] }, T([shoePos[0] + side * 0.061, shoePos[1] + 0.042, shoePos[2] + 0.01], [0, side * 82, -fp * side]), 'sole', { role: 'shoe', smoothAngle: 0 }));
      if (isV9) {
        for (const [li, ly, lz] of [[0, 0.054, 0.058], [1, 0.064, 0.042], [2, 0.074, 0.026]] as const) {
          add(P(id.replace('leg', `shoe_lace_${li}`), 'Sneaker lace', 'blob', { rx: 0.024, ry: 0.005, rz: 0.005, lat: 3, lon: 6 }, T([shoePos[0], shoePos[1] + ly, shoePos[2] + lz], [-fp, side * -8, 0]), 'sole', { role: 'shoe', smoothAngle: 50 }));
        }
      }
    }
  }

  // ---- pelvis + jacket torso + tailored collar: matched radial segments (zero hem zig-zag!)
  const hipR = lerp(0.12, 0.14, b), waistR = lerp(0.122, 0.102, b), chestR = lerp(0.15, 0.135, b) * sw;
  const trunkSeg = res(isV9 ? 26 : isV8 ? 18 : isHigh ? 12 : 6);
  add(P('pelvis', 'Pelvis (pants)', 'lathe', { profile: [[hipR * 0.88, hipY - 0.075], [hipR * 1.0, hipY - 0.002]], segments: trunkSeg, sx: 1, sz: 0.74, capBottom: true }, T(), 'pants', { role: 'leg', smoothAngle: 70 }));
  add(P('torso', 'Torso (jacket)', 'lathe', { profile: [[hipR * 1.08, hipY - 0.008], [waistR * 1.04, waistY], [chestR, chestY], [shX * 0.96, shoulderY]], segments: trunkSeg, sx: 1, sz: 0.74 }, T(), 'identity', { role: 'torso', smoothAngle: 65 }));
  // Sculpted jacket collar + neck bridge
  add(P('collar', 'Jacket collar', 'lathe', { profile: [[shX * 0.62, shoulderY - 0.010], [0.064, shoulderY + 0.042]], segments: trunkSeg, sx: 1, sz: 0.82 }, T(), 'collar', { role: 'torso', smoothAngle: 55 }));
  if ((p.__templateVersion ?? 9) >= 4) {
    const cz = chestR * 0.74 + 0.005;
    add(P('placket', 'Jacket placket', 'plate', { outline: [[-0.016, -0.14], [0.016, -0.14], [0.018, 0.14], [-0.018, 0.14]] as Vec2[] }, T([0, (waistY + shoulderY) * 0.5, cz], [-4, 0, 0]), 'collar', { role: 'torso', smoothAngle: 0 }));
    if (isV8) {
      for (const [bi, by] of [[0, waistY + 0.05], [1, chestY], [2, shoulderY - 0.04]] as const) {
        add(P(`btn_${bi}`, `Jacket button ${bi + 1}`, 'blob', { rx: 0.011, ry: 0.011, rz: 0.007, lat: 3, lon: 6 }, T([0, by, cz + 0.006]), 'sole', { role: 'torso', smoothAngle: 50 }));
      }
    }
  }

  // ---- apron with wrapped waist sash + refined ramen-bowl emblem
  if (p.apron >= 0.5) {
    const wz = Math.max(hipR, waistR) * 0.74 + 0.014;
    add(P('apron_tie', 'Apron waist sash', 'lathe', { profile: [[waistR * 1.09, waistY - 0.025], [waistR * 1.08, waistY + 0.018]], segments: trunkSeg, sx: 1.02, sz: 0.78 }, T(), 'apron', { role: 'apron', smoothAngle: 60 }));
    if ((p.__templateVersion ?? 9) >= 5) {
      add(P('apron', 'Waist apron', 'custom', curvedPanel(Math.max(hipR, waistR) * 1.12, wz + 0.008, -0.22, 0.015, Math.PI * 0.88, isV9 ? 16 : isV8 ? 12 : isHigh ? 8 : 4, isV9 ? 4 : isV8 ? 3 : isHigh ? 2 : 1, 1.12, 0.018), T([0, waistY - 0.005, 0]), 'apron', { role: 'apron', smoothAngle: 55 }));
      add(P('emblem', 'Apron emblem (bowl)', 'plate', { outline: [[-0.046, 0.014], [0.046, 0.014], [0.034, -0.02], [0.014, -0.032], [-0.014, -0.032], [-0.034, -0.02]] as Vec2[] }, T([0, waistY - 0.11, wz + 0.028], [-6, 0, 0]), 'emblem', { role: 'emblem', smoothAngle: 0 }));
      if (isV7) {
        const bz = -(Math.max(hipR, waistR) * 0.74 + 0.018);
        add(P('apron_bow', 'Apron obi bow', 'plate', { outline: [[-0.01, -0.016], [0.068, -0.034], [0.075, 0.024], [-0.01, 0.014]] as Vec2[] }, T([0.01, waistY - 0.005, bz], [10, 14, -10]), 'apron', { role: 'apron', mirror: true, smoothAngle: 0 }));
      }
    } else {
      add(P('apron', 'Waist apron', 'plate', { outline: [[-0.12, -0.21], [0.12, -0.21], [0.13, -0.02], [0.105, 0.025], [-0.105, 0.025], [-0.13, -0.02]] as Vec2[] }, T([0, waistY - 0.015, wz], [-7, 0, 0]), 'apron', { role: 'apron', smoothAngle: 0 }));
      add(P('emblem', 'Apron emblem (bowl)', 'plate', { outline: [[-0.048, 0.014], [0.048, 0.014], [0.036, -0.02], [0.014, -0.032], [-0.014, -0.032], [-0.036, -0.02]] as Vec2[] }, T([0, waistY - 0.1, wz + 0.011], [-7, 0, 0]), 'emblem', { role: 'emblem', smoothAngle: 0 }));
    }
  }

  // ---- arms: sleeves with subtle cuff flare, tapered forearm, sculpted hand
  const sleeve = (id: string, name: string, a: Vec3, el: Vec3, w: Vec3) => {
    const r0: Vec3 = [a[0] * 0.72, a[1] + 0.005, a[2]];
    add(P(`${id}_sleeve`, `${name} sleeve`, 'tube', { path: [r0, el, lerp3(el, w, 0.42)], radii: [0.072, 0.053, 0.056], sides: res(isV9 ? 18 : isV8 ? 14 : isHigh ? 9 : 4), capStart: false, capEnd: false }, T(), 'identity', { role: 'arm', smoothAngle: 95 }));
    add(P(`${id}_forearm`, `${name} forearm`, 'tube', { path: [lerp3(el, w, 0.24), lerp3(el, w, 1.04)], radii: [0.038, 0.032], sides: res(isV9 ? 16 : isV8 ? 12 : isHigh ? 8 : 4), capStart: false, capEnd: false }, T(), 'skin', { role: 'arm', smoothAngle: 95 }));
    if ((p.__templateVersion ?? 9) >= 5) {
      add(P(`${id}_hand`, `${name} hand`, 'custom', sculptedHand(id === 'arm_r' ? 1 : -1), T(lerp3(el, w, 1.06)), 'skin', { role: 'hand', smoothAngle: 65 }));
      if (isV7) {
        add(P(`${id}_cuff`, `${name} sleeve cuff`, 'tube', { path: [lerp3(el, w, 0.34), lerp3(el, w, 0.46)], radii: [0.056, 0.058], sides: res(isV9 ? 16 : isV8 ? 12 : 8), capStart: false, capEnd: false }, T(), 'collar', { role: 'arm', smoothAngle: 60 }));
      }
    } else {
      add(P(`${id}_hand`, `${name} hand`, 'blob', { rx: 0.044, ry: 0.048, rz: 0.042, lat: 3, lon: res(3) }, T(lerp3(el, w, 1.12)), 'skin', { role: 'hand', smoothAngle: 70 }));
    }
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

  // ---- held item (3D dished spoon/ladle, layered notebook, draped shoulder towel)
  const h0 = pose ? lWrist : rWrist;
  if (item === 1 || item === 2) {
    const ladle = item === 2; const len = ladle ? 0.2 : 0.14;
    const tip: Vec3 = pose ? [h0[0] - 0.01, h0[1] + len * 0.8, h0[2] + 0.04] : [lerp(h0[0], ladle ? 0.15 : 0.06, e), h0[1] + lerp(len, len * 0.65, e), h0[2] + lerp(0.02, 0.0, e)];
    add(P('spoon', ladle ? 'Ladle handle' : 'Tasting spoon', 'tube', { path: [[h0[0], h0[1] - 0.06, h0[2] + 0.02], tip], radii: [ladle ? 0.014 : 0.012, 0.01], sides: 3, capStart: false }, T(), 'steel', { role: 'spoon', smoothAngle: 0 }));
    add(P('spoon_bowl', ladle ? 'Ladle bowl' : 'Spoon bowl', 'custom',
      ladle ? dishedBowl(0.056, 0.056, 0.036) : dishedBowl(0.034, 0.044, 0.018),
      T([tip[0], tip[1] + 0.012, tip[2] + (ladle ? 0.04 : 0.022)], [lerp(0, -20, e), 0, 0]), 'steel', { role: 'spoon', smoothAngle: 45 }));
  } else if (item === 3) {
    add(P('notebook', 'Notebook', 'box', { w: 0.15, h: 0.19, d: 0.024 }, T([h0[0] - 0.02, h0[1] + 0.04, h0[2] + 0.02], [-18, -10, 6]), 'prop', { role: 'spoon', smoothAngle: 0 }));
    add(P('notebook_pages', 'Notebook pages', 'plate', { outline: [[-0.068, -0.088], [0.068, -0.088], [0.068, 0.088], [-0.068, 0.088]] as Vec2[] }, T([h0[0] - 0.018, h0[1] + 0.042, h0[2] + 0.033], [-18, -10, 6]), 'sole', { role: 'spoon', smoothAngle: 0 }));
  } else if (item === 4) {
    add(P('towel', 'Towel', 'plate', { outline: [[-0.052, -0.2], [0.052, -0.2], [0.058, 0.0], [0.032, 0.042], [-0.032, 0.042], [-0.058, 0.0]] as Vec2[] }, T([shX * 0.62, shoulderY - 0.07, Math.max(chestR, shX) * 0.74 + 0.008], [-14, 0, 4]), 'prop', { role: 'spoon', smoothAngle: 0 }));
    add(P('towel_back', 'Towel (back)', 'plate', { outline: [[-0.052, -0.16], [0.052, -0.16], [0.058, 0.0], [-0.058, 0.0]] as Vec2[] }, T([shX * 0.62, shoulderY - 0.05, -Math.max(chestR, shX) * 0.74 - 0.008], [14, 0, 4]), 'prop', { role: 'spoon', smoothAngle: 0 }));
  }

  // ---- head + sculpted nose + ears + expressive anime face
  if ((p.__templateVersion ?? 9) >= 5) {
    add(P('head', 'Head', 'custom', isV9 ? sculptedAnimeHeadConsole(headR, res(28)) : isV8 ? sculptedAnimeHeadUltra(headR, res(20)) : isHigh ? sculptedAnimeHeadHigh(headR, res(14)) : sculptedAnimeHead(headR, res(6)), T([0, headY, headZ]), 'skin', { role: 'head', smoothAngle: 75 }));
  } else {
    add(P('head', 'Head', 'blob', { rx: headR, ry: headR * 1.03, rz: headR * 0.95, lat: res(4), lon: res(7) }, T([0, headY, headZ]), 'skin', { role: 'head', smoothAngle: 75, deform: { taper: 0.22 } }));
  }
  add(P('nose', 'Nose', 'custom', sculptedNose(hs), T([0, headY - 0.062 * hs, front - 0.015]), 'skin', { role: 'face', smoothAngle: 50 }));
  if (isV9) {
    add(P('ear', 'Ear', 'blob', { rx: 0.022 * hs, ry: 0.034 * hs, rz: 0.016 * hs, lat: 6, lon: 10 }, T([headR * 0.94, headY - 0.03 * hs, headZ - 0.012], [0, 12, -8]), 'skin', { role: 'head', mirror: true, smoothAngle: 75 }));
  } else {
    add(P('ear', 'Ear', 'plate', { outline: [[-0.018, -0.028], [0.022, -0.016], [0.026, 0.024], [-0.014, 0.032]].map(([x, y]) => [x * hs, y * hs]) as Vec2[] }, T([headR * 0.95, headY - 0.03 * hs, headZ - 0.015], [0, 72, 0]), 'skin', { role: 'head', mirror: true, smoothAngle: 40 }));
  }

  const es = p.eyeSize * hs;
  const eyeY = headY - 0.022 * hs, eyeX = 0.076 * hs, ez = front - 0.011;
  const face = (id: string, name: string, outline: Vec2[], x: number, y: number, dz: number, m: string, ry: number, mirror = true, rz = 0) =>
    add(P(id, name, 'plate', { outline }, T([x, y, ez + dz], [0, ry, rz]), m, { role: id === 'mouth' || id === 'blush' ? 'face' : 'eye', mirror, smoothAngle: 0 }));
  const sc = (o: Vec2[], s: number): Vec2[] => o.map(([x, y]) => [x * s, y * s]);
  // Refined almond anime eye contour (sleeker than v2's boxy polygon)
  face('eye', 'Eye white', sc([[-0.046, -0.036], [0.046, -0.032], [0.056, 0.010], [0.040, 0.044], [-0.038, 0.042], [-0.054, 0.004]], es), eyeX, eyeY, 0.0, 'eyeWhite', 17);
  if (isV9) {
    add(P('iris', 'Iris', 'blob', { rx: 0.034 * es, ry: 0.044 * es, rz: 0.009 * es, lat: 6, lon: 14 }, T([eyeX - 0.005, eyeY - 0.004 * es, ez + 0.006], [0, 17, 0]), 'iris', { role: 'eye', mirror: true, smoothAngle: 75 }));
  } else {
    face('iris', 'Iris', sc(polygon(isV8 ? 16 : isHigh ? 10 : 5, 0.033, 0.044), es), eyeX - 0.005, eyeY - 0.004 * es, 0.007, 'iris', 17);
  }
  face('pupil', 'Pupil', sc(polygon(isV8 ? 12 : isHigh ? 8 : 4, 0.015, 0.021), es), eyeX - 0.005, eyeY - 0.005 * es, 0.013, 'pupil', 17);
  face('shine', 'Eye shine', sc(polygon(isV8 ? 10 : isHigh ? 8 : 4, 0.012, 0.014), es), eyeX + 0.012 * es, eyeY + 0.018 * es, 0.018, 'shine', 17);
  if ((p.__templateVersion ?? 9) >= 4) {
    face('shine_2', 'Eye sparkle', sc(polygon(3, 0.006, 0.007), es), eyeX - 0.014 * es, eyeY - 0.016 * es, 0.018, 'shine', 17);
  }
  face('lash', 'Upper lash', sc([[-0.058, 0.014], [-0.004, 0.046], [0.058, 0.034], [0.068, 0.054], [-0.004, 0.066]], es), eyeX, eyeY, 0.012, 'pupil', 17);
  if (isV7) {
    face('lash_low', 'Lower lash', sc([[-0.036, -0.044], [0.038, -0.038], [0.040, -0.046], [-0.036, -0.050]], es), eyeX, eyeY, 0.009, 'pupil', 17);
  }
  face('brow', 'Brow', [[-0.038, 0], [0.04, 0.008], [0.04, 0.019], [-0.038, 0.011]], eyeX, eyeY + 0.078 * es, 0.005, 'hair', 17, true, -lerp(0, 9, 1 - p.smile));
  const sm = p.smile;
  face('mouth', 'Mouth', sm > 0.15
    ? [[-0.028, 0.004], [0.028, 0.004], [0.018, -0.02 * sm - 0.004], [0, -0.026 * sm - 0.004], [-0.018, -0.02 * sm - 0.004]]
    : [[-0.022, 0.002], [0.022, 0.002], [0.022, -0.005], [-0.022, -0.005]], 0, headY - 0.118 * hs, -0.033, 'mouth', 0, false);
  if (p.blush >= 0.5) face('blush', 'Blush', polygon(4, 0.024, 0.01), eyeX + 0.028 * hs, eyeY - 0.062 * hs, -0.018, 'blush', 26);

  // ---- hair: tucked cleanly under cap (zero clipping!), flowing locks, ponytail tie
  const hv = p.hairVolume, sp = p.hairSpikiness, hy = headY, hz = headZ;
  const longHair = hairStyle === 1;
  const ryH = headR * 1.03;
  const headRadiusAt = (yf: number) => headR * Math.sqrt(Math.max(0, 1 - yf * yf)) * (1 + 0.22 * yf);
  // Tuck hair cap tightly under Cap crown to prevent z-fighting/clipping
  const wearingCap = headwear === 2;
  const th = (wearingCap ? 1.01 : 1.09) * hv;
  add(P('hair', 'Hair cap', 'lathe', {
    profile: [[headRadiusAt(0.02) * (th * 1.03), 0.02 * ryH], [headRadiusAt(0.58) * (th * 1.06) + 0.012, 0.64 * ryH], [0, ryH * (wearingCap ? 1.04 : 1.08 + 0.08 * hv)]],
    segments: res(isV9 ? 26 : isV8 ? 18 : isHigh ? 12 : 6), sz: 0.95,
  }, T([0, hy, hz], [wearingCap ? -12 : -20, 0, 0]), 'hair', { role: 'hair', smoothAngle: 75 }));
  add(P('hair_back', longHair ? 'Long hair (back)' : 'Hair (back)', 'blob', longHair
    ? { rx: headR * 1.12 * hv, ry: headR * 1.52 * hv, rz: headR * 0.8 * hv, lat: isV9 ? 12 : isV8 ? 9 : isHigh ? 6 : 3, lon: res(isV9 ? 22 : isV8 ? 16 : isHigh ? 10 : 4) }
    : { rx: headR * 1.06 * hv, ry: headR * 0.96 * hv, rz: headR * 0.85 * hv, lat: isV9 ? 12 : isV8 ? 9 : isHigh ? 6 : 3, lon: res(isV9 ? 22 : isV8 ? 16 : isHigh ? 10 : 4) },
  T([0, hy - (longHair ? 0.16 : 0.02) * hs, hz - headR * (longHair ? 0.34 : 0.24)], [longHair ? 6 : 12, 0, 0]), 'hair', { role: 'hair', smoothAngle: 70 }));
  const isV5 = (p.__templateVersion ?? 9) >= 5;
  const spike = (id: string, name: string, rootPt: Vec3, mid: Vec3, tip: Vec3, r: number, role = 'hair') => {
    if (isV5) {
      const pts = [rootPt, mid, tip].map(([x, y, z]) => [x * hs, y * hs, z * hs] as Vec3);
      add(P(id, name, 'custom', sculptedHairLock(pts, [r * 1.15 * hs * hv, r * 0.85 * hs * hv, 0], 0.022 * hs), T([0, hy, hz]), 'hair', { role, smoothAngle: 60 }));
    } else {
      add(P(id, name, 'tube', { path: [rootPt, mid, tip].map(([x, y, z]) => [x * hs, hy + y * hs, hz + z * hs] as Vec3), radii: [r * hs * hv, r * 0.58 * hs * hv, 0], sides: 3, capStart: false }, T(), 'hair', { role, smoothAngle: 45 }));
    }
  };
  const bl = p.bangs;
  const bangY = wearingCap ? 0.11 : 0.16;
  spike('bang_c', 'Bang (centre)', [0.0, bangY + 0.01, 0.09], [0.018, bangY - 0.035, 0.205], [0.042, bangY - 0.145 * bl, 0.212], 0.066, 'bangs');
  spike('bang_l', 'Bang (left)', [-0.072, bangY, 0.08], [-0.102, bangY - 0.045, 0.192], [-0.132, bangY - 0.18 * bl, 0.185], 0.060, 'bangs');
  spike('bang_r', 'Bang (right)', [0.072, bangY, 0.08], [0.105, bangY - 0.04, 0.188], [0.138, bangY - 0.15 * bl, 0.18], 0.056, 'bangs');
  const sideLen = longHair ? 0.42 : hairStyle === 3 ? 0.07 : 0.14 * sp;
  spike('side_l', 'Side lock (left)', [-0.165, 0.075, 0.04], [-0.205, -0.025, 0.065], [-0.19, -sideLen - 0.03, 0.085], longHair ? 0.064 : 0.048);
  spike('side_r', 'Side lock (right)', [0.165, 0.075, 0.04], [0.205, -0.025, 0.065], [0.19, -sideLen - 0.03, 0.085], longHair ? 0.064 : 0.048);
  if (isV7) {
    // Extra outer temple bangs + lower cheek-framing layers for lush AAA anime hair silhouette
    spike('bang_ol', 'Outer bang (left)', [-0.125, bangY - 0.02, 0.07], [-0.165, bangY - 0.07, 0.145], [-0.178, bangY - 0.21 * bl, 0.14], 0.048, 'bangs');
    spike('bang_or', 'Outer bang (right)', [0.125, bangY - 0.02, 0.07], [0.165, bangY - 0.07, 0.145], [0.178, bangY - 0.19 * bl, 0.14], 0.048, 'bangs');
    spike('side_bl', 'Back lock (left)', [-0.15, 0.04, -0.07], [-0.20, -0.08, -0.06], [-0.17, -sideLen - 0.08, -0.04], longHair ? 0.068 : 0.052);
    spike('side_br', 'Back lock (right)', [0.15, 0.04, -0.07], [0.20, -0.08, -0.06], [0.17, -sideLen - 0.08, -0.04], longHair ? 0.068 : 0.052);
  }
  if (hairStyle === 0) {
    if (!wearingCap) spike('spike_top', 'Top spike', [0.0, 0.16, -0.02], [0.02, 0.26, -0.06], [0.04, 0.22 + 0.16 * sp, -0.12], 0.068);
    spike('spike_bl', 'Back spike (left)', [-0.08, 0.12, -0.12], [-0.14, 0.17, -0.2], [-0.16 - 0.08 * sp, 0.18 + 0.06 * sp, -0.24 - 0.08 * sp], 0.062);
    spike('spike_br', 'Back spike (right)', [0.08, 0.12, -0.12], [0.15, 0.15, -0.2], [0.2 + 0.08 * sp, 0.13 + 0.05 * sp, -0.22 - 0.08 * sp], 0.062);
  } else if (hairStyle === 2) {
    add(P('hair_tie', 'Ponytail tie', 'lathe', { profile: [[0.07 * hs, -0.015 * hs], [0.07 * hs, 0.015 * hs]], segments: 4 }, T([0, hy + 0.145 * hs, hz - 0.185 * hs], [72, 0, 0]), 'band', { role: 'hair', smoothAngle: 60 }));
    add(P('ponytail', 'Ponytail', 'tube', { path: ([[0, 0.14, -0.18], [0.02, 0.2, -0.31], [0.05, 0.02, -0.37], [0.03, -0.2 - 0.06 * sp, -0.32]] as Vec3[]).map(([x, y, z]) => [x * hs, hy + y * hs, hz + z * hs] as Vec3), radii: [0.058 * hs * hv, 0.074 * hs * hv, 0.05 * hs * hv, 0], sides: isV9 ? 16 : isV8 ? 12 : isHigh ? 8 : 4, capStart: false }, T(), 'hair', { role: 'hair', smoothAngle: 80 }));
  }

  // ---- headwear (clean clearance, sculpted curved cap visor)
  const bandY = hy + 0.1 * hs;
  if (headwear === 1 || headwear === 3) {
    const bandana = headwear === 3;
    add(P('headband', bandana ? 'Bandana' : 'Headband', 'lathe', { profile: bandana ? [[headR * 1.07, -0.035 * hs], [headR * 1.02, 0.06 * hs]] : [[headR * 1.05, -0.022 * hs], [headR * 1.05, 0.022 * hs]], segments: res(isV9 ? 26 : isV8 ? 18 : isHigh ? 12 : 6), sx: 1.07 * hv, sz: 1.05 * hv }, T([0, bandY, hz - 0.012], [-12, 0, 0]), 'band', { role: 'headband', smoothAngle: 60 }));
    const L = bandana ? 0.45 : p.headbandTails; const bz = hz - headR * 1.06;
    if (L > 0.05) for (const [side, id] of [[-1, 'ribbon_l'], [1, 'ribbon_r']] as const) {
      add(P(id, side < 0 ? 'Headband tail (left)' : 'Headband tail (right)', 'tube', {
        path: [[side * 0.02, bandY - 0.01, bz], [side * 0.07 * L, bandY - 0.1 * L, bz - 0.13 * L], [side * 0.1 * L, bandY - 0.26 * L, bz - 0.2 * L]],
        radii: [0.034, 0.03, 0.0], sides: 3, flatten: 0.3, capStart: false,
      }, T(), 'band', { role: 'ribbon', smoothAngle: 50 }));
    }
  } else if (headwear === 2) {
    // Cleanly lifted cap dome (zero hair clipping!) + sculpted forward peak brim
    add(P('headband', 'Cap', 'lathe', { profile: [[headR * 1.14, 0], [headR * 0.88, 0.11 * hs], [0, 0.165 * hs]], segments: res(isV9 ? 26 : isV8 ? 18 : isHigh ? 12 : 6), sx: 1.07 * hv, sz: 1.07 * hv }, T([0, hy + 0.072 * hs, hz - 0.012], [-10, 0, 0]), 'band', { role: 'headband', smoothAngle: 70 }));
    add(P('cap_brim', 'Cap brim', 'plate', { outline: [[-0.13, 0], [0.13, 0], [0.105, 0.105], [0, 0.145], [-0.105, 0.105]].map(([x, y]) => [x * hs, y * hs]) as Vec2[] }, T([0, hy + 0.09 * hs, hz + headR * 0.96], [98, 0, 0]), 'band', { role: 'headband', smoothAngle: 0 }));
    if (isV7) add(P('cap_btn', 'Cap crown button', 'blob', { rx: 0.022 * hs, ry: 0.014 * hs, rz: 0.022 * hs, lat: 3, lon: 6 }, T([0, hy + 0.23 * hs, hz - 0.03 * hs]), 'collar', { role: 'headband', smoothAngle: 60 }));
  }

  // ---- pose: full 3D head/body articulation, overlapping secondary motion & squash-and-stretch
  if (pose) {
    const lag = pose.ribbonLag ?? 0;
    for (const part of parts) {
      if (POSED_WORLD_IDS.test(part.id)) continue;
      if (part.id === 'pelvis') {
        rotatePart3(part, leanPivot, [0, (pose.twist ?? 0) * -0.25, (pose.roll ?? 0) * 0.5]);
        part.transform = { ...part.transform, t: vadd(part.transform.t, root) };
        continue;
      }
      // Overlapping secondary motion: ribbons, ponytail, apron sway & hair bounce
      if (Math.abs(lag) > 1e-4) {
        if (part.id.startsWith('ribbon_')) {
          const rside = part.id.endsWith('_l') ? -1 : 1;
          part.deform = { ...part.deform, bend: -lag * 0.35, bendX: rside * lag * 0.18, twist: rside * lag * 16 };
        } else if (part.id === 'ponytail') {
          part.deform = { ...part.deform, bend: -lag * 0.32, bendX: -(pose.twist ?? 0) * 0.008 };
        } else if (part.id === 'apron' || part.id === 'emblem') {
          rotatePart3(part, [0, waistY, 0], [-lag * 10 - pose.lean * 0.25, 0, 0]);
        } else if (part.id.startsWith('spike_') || part.id.startsWith('side_')) {
          part.deform = { ...part.deform, bend: -lag * 0.14 };
        }
      }
      if (HEAD_IDS.test(part.id)) rotatePart3(part, [0, neckTop, 0], headAngles);
      rotatePart3(part, leanPivot, bodyAngles);
      part.transform = { ...part.transform, t: vadd(part.transform.t, root) };
    }
    if (pose.squash) applyPlayerSquash(parts, pose.squash);
  }

  // ---- final uniform height scale about the feet
  const k = p.height;
  if (k !== 1) for (const part of parts) {
    if (part.kind === 'tube') part.params = { ...part.params, path: (part.params.path as Vec3[]).map(v => v.map(c => c * k) as Vec3), radii: (part.params.radii as number[]).map(r => r * k) };
    else if (part.kind === 'lathe') part.params = { ...part.params, profile: (part.params.profile as Vec2[]).map(([r, y]) => [r * k, y * k]) };
    part.transform = { ...part.transform, t: part.transform.t.map(c => c * k) as Vec3, s: part.kind === 'tube' || part.kind === 'lathe' ? part.transform.s : part.transform.s.map(c => c * k) as Vec3 };
  }
  // ---- AAA baked per-vertex AO & stylized gradient shading (v4+)
  if ((p.__templateVersion ?? 9) >= 4) {
    for (const part of parts) {
      if (part.id === 'iris') part.shade = { min: 0.58, max: 1.0, invertY: true };
      else if (part.id === 'eye') part.shade = { min: 0.80, max: 1.0, invertY: true };
      else if (part.id === 'shine' || part.id === 'shine_2' || part.id === 'pupil' || part.id === 'lash' || part.id === 'lash_low') part.shade = undefined;
      else if (part.role === 'head' || part.role === 'face') part.shade = { min: 0.84, max: 1.0 };
      else if (part.role === 'hair' || part.role === 'bangs') part.shade = { min: 0.66, max: 1.0 };
      else if (part.role === 'torso') part.shade = { min: 0.72, max: 1.0 };
      else if (part.role === 'leg') part.shade = { min: 0.66, max: 0.98 };
      else if (part.role === 'shoe') part.shade = { min: 0.74, max: 1.0 };
      else if (part.role === 'apron' || part.role === 'emblem') part.shade = { min: 0.80, max: 1.0 };
      else part.shade = { min: 0.76, max: 1.0 };
    }
  }
  return parts;
}

const JUNE = PLAYER_PRESETS[0];
export const animePlayer: Template = {
  id: 'anime_player', version: 9, name: 'Anime player', category: 'character', backend: 'procedural-template',
  description: 'AAA stylized anime player (v4: baked AO/gradient shading, zero-gap hair, jacket placket, sneaker tongues, multi-tone anime eyes, brushed metal utensils, Spyro-tier rig).',
  defaults: presetParams(JUNE), params: PARAMS, aliases: ALIASES,
  materials: () => playerMaterials(JUNE),
  build: buildPlayer,
  presets: PLAYER_PRESETS.map(pr => ({ id: pr.id, name: `${pr.name} (P${pr.slot + 1})`, description: pr.blurb, params: presetParams(pr), materials: () => playerMaterials(pr) })),
};
