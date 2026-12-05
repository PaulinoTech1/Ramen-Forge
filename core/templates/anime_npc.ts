// Anime NPC suite template (v1): 25 distinct Worcester / Ramen Time NPCs across
// 5 world districts (Kitchen Crew, Night-Market Vendors, Local Regulars,
// Delivery & Night Owls, Festival & VIP Guests). Built on the console-grade
// anime_player v9 sculpted 3D anatomy + Stage-2 Spyro-tier animation rig.
import type { MaterialDoc } from '../doc';
import { animePlayer, buildPlayer, playerMaterials, presetParams, type PlayerPreset } from './anime_player';
import type { Template } from './types';

type RGB = [number, number, number];

export interface NpcPreset extends PlayerPreset {
  district: 'npc_kitchen' | 'npc_market' | 'npc_regulars' | 'npc_night' | 'npc_vip';
  roleTitle: string;
  skin: RGB;
}

// Diverse, natural stylized anime skin tones
const SKIN = {
  fair: [0.99, 0.85, 0.74] as RGB,
  warm: [0.97, 0.80, 0.65] as RGB,
  olive: [0.88, 0.70, 0.54] as RGB,
  tan: [0.78, 0.56, 0.40] as RGB,
  brown: [0.60, 0.40, 0.27] as RGB,
  deep: [0.40, 0.25, 0.18] as RGB,
};

export const NPC_PRESETS: NpcPreset[] = [
  // ---- 1. Ramen Shop & Kitchen Crew (5)
  {
    id: 'npc_master_kenji', slot: 100, district: 'npc_kitchen', name: 'Master Kenji', roleTitle: 'Head Ramen Chef',
    blurb: 'the veteran broth master behind the counter since day one',
    skin: SKIN.warm, identity: [0.95, 0.94, 0.90], secondary: [0.18, 0.20, 0.26], hair: [0.22, 0.23, 0.28], iris: [0.22, 0.16, 0.12],
    band: [0.80, 0.14, 0.14], shoes: [0.16, 0.16, 0.20], pants: [0.12, 0.14, 0.18],
    params: { height: 1.08, shoulderWidth: 1.16, build: 0.15, hairStyle: 3, headwear: 1, headbandTails: 1.2, apron: 1, heldItem: 2, smile: 0.6, energy: 0.7 },
  },
  {
    id: 'npc_hana_sous', slot: 101, district: 'npc_kitchen', name: 'Hana', roleTitle: 'Sous Chef',
    blurb: 'the precision tare mixer keeping every bowl balanced',
    skin: SKIN.fair, identity: [0.16, 0.24, 0.46], secondary: [0.94, 0.93, 0.88], hair: [0.10, 0.09, 0.14], iris: [0.24, 0.42, 0.68],
    band: [0.85, 0.36, 0.18], shoes: [0.25, 0.28, 0.36], pants: [0.11, 0.13, 0.20],
    params: { height: 0.98, build: 0.65, hairStyle: 2, headwear: 1, headbandTails: 0.8, apron: 1, heldItem: 1, smile: 0.85, energy: 0.85 },
  },
  {
    id: 'npc_tomas_noodle', slot: 102, district: 'npc_kitchen', name: 'Tomas', roleTitle: 'Noodle Puller',
    blurb: 'hand-cuts alkaline noodles at 5 AM with flour on his sleeves',
    skin: SKIN.tan, identity: [0.34, 0.30, 0.26], secondary: [0.88, 0.82, 0.70], hair: [0.14, 0.10, 0.08], iris: [0.32, 0.20, 0.12],
    band: [0.20, 0.22, 0.26], shoes: [0.42, 0.26, 0.16], pants: [0.16, 0.15, 0.14],
    params: { height: 1.05, shoulderWidth: 1.2, build: 0.1, hairStyle: 3, headwear: 3, apron: 1, heldItem: 4, smile: 0.75, energy: 0.6 },
  },
  {
    id: 'npc_mei_counter', slot: 103, district: 'npc_kitchen', name: 'Mei', roleTitle: 'Counter Host',
    blurb: 'remembers every regular order before they sit down',
    skin: SKIN.fair, identity: [0.54, 0.22, 0.40], secondary: [0.96, 0.90, 0.86], hair: [0.07, 0.07, 0.10], iris: [0.36, 0.20, 0.28],
    shoes: [0.76, 0.24, 0.36], pants: [0.14, 0.12, 0.16],
    params: { height: 0.95, build: 0.7, hairStyle: 1, headwear: 0, apron: 1, heldItem: 3, smile: 0.95, blush: 1, energy: 0.8 },
  },
  {
    id: 'npc_dante_dish', slot: 104, district: 'npc_kitchen', name: 'Dante', roleTitle: 'Late-Shift Prep',
    blurb: 'keeps the broth pots spotless and blasts synthwave out back',
    skin: SKIN.olive, identity: [0.18, 0.44, 0.30], secondary: [0.80, 0.88, 0.82], hair: [0.18, 0.12, 0.08], iris: [0.22, 0.48, 0.30],
    band: [0.12, 0.30, 0.22], shoes: [0.85, 0.44, 0.16], pants: [0.12, 0.16, 0.16],
    params: { height: 1.0, build: 0.25, hairStyle: 0, hairSpikiness: 1.15, headwear: 2, apron: 1, heldItem: 4, smile: 0.8, energy: 0.95 },
  },

  // ---- 2. Worcester Night-Market Vendors (5)
  {
    id: 'npc_amara_tea', slot: 105, district: 'npc_market', name: 'Amara', roleTitle: 'Matcha & Boba Vendor',
    blurb: 'whisks ceremonial matcha under warm paper lanterns',
    skin: SKIN.deep, identity: [0.42, 0.66, 0.44], secondary: [0.96, 0.94, 0.84], hair: [0.06, 0.05, 0.06], iris: [0.24, 0.16, 0.10],
    band: [0.26, 0.48, 0.30], shoes: [0.88, 0.72, 0.30], pants: [0.14, 0.18, 0.14],
    params: { height: 1.01, build: 0.7, hairStyle: 2, headwear: 1, headbandTails: 0.7, apron: 1, heldItem: 2, smile: 0.9, energy: 0.75 },
  },
  {
    id: 'npc_mateo_grill', slot: 106, district: 'npc_market', name: 'Mateo', roleTitle: 'Yakitori Grill Master',
    blurb: 'fans binchotan embers for smoky late-night skewers',
    skin: SKIN.tan, identity: [0.80, 0.22, 0.16], secondary: [0.20, 0.16, 0.16], hair: [0.10, 0.07, 0.06], iris: [0.42, 0.22, 0.12],
    band: [0.16, 0.12, 0.14], shoes: [0.76, 0.24, 0.16], pants: [0.12, 0.11, 0.12],
    params: { height: 1.07, shoulderWidth: 1.18, build: 0.12, hairStyle: 0, hairSpikiness: 0.85, headwear: 3, apron: 1, heldItem: 4, smile: 0.7, energy: 0.9 },
  },
  {
    id: 'npc_yuki_mochi', slot: 107, district: 'npc_market', name: 'Yuki', roleTitle: 'Mochi & Taiyaki Baker',
    blurb: 'fills warm custard taiyaki right beside the ramen stall',
    skin: SKIN.fair, identity: [0.96, 0.62, 0.72], secondary: [0.99, 0.96, 0.94], hair: [0.34, 0.22, 0.20], iris: [0.58, 0.28, 0.42],
    band: [0.86, 0.36, 0.52], shoes: [0.92, 0.48, 0.60], pants: [0.22, 0.18, 0.22],
    params: { height: 0.92, headSize: 1.2, build: 0.75, hairStyle: 2, headwear: 1, headbandTails: 1.1, apron: 1, heldItem: 1, smile: 1.0, blush: 1, energy: 0.95 },
  },
  {
    id: 'npc_omar_spice', slot: 108, district: 'npc_market', name: 'Omar', roleTitle: 'Chili-Oil Merchant',
    blurb: 'brews small-batch Sichuan chili crisp in numbered jars',
    skin: SKIN.olive, identity: [0.88, 0.62, 0.14], secondary: [0.50, 0.12, 0.14], hair: [0.09, 0.08, 0.08], iris: [0.36, 0.24, 0.10],
    band: [0.56, 0.12, 0.16], shoes: [0.52, 0.20, 0.14], pants: [0.16, 0.12, 0.10],
    params: { height: 1.03, shoulderWidth: 1.06, build: 0.25, hairStyle: 3, headwear: 3, apron: 1, heldItem: 3, smile: 0.65, energy: 0.6 },
  },
  {
    id: 'npc_clara_florist', slot: 109, district: 'npc_market', name: 'Clara', roleTitle: 'Lantern & Flower Stall',
    blurb: 'strings yuzu blossoms and warm lanterns over the alley',
    skin: SKIN.fair, identity: [0.64, 0.52, 0.86], secondary: [0.96, 0.95, 0.90], hair: [0.66, 0.28, 0.14], iris: [0.30, 0.56, 0.42],
    shoes: [0.46, 0.38, 0.72], pants: [0.18, 0.18, 0.24],
    params: { height: 0.97, build: 0.68, hairStyle: 1, headwear: 0, apron: 1, heldItem: 0, smile: 0.85, energy: 0.45 },
  },

  // ---- 3. Local Regulars & Foodies (5)
  {
    id: 'npc_devon_critic', slot: 110, district: 'npc_regulars', name: 'Devon', roleTitle: 'Food Critic',
    blurb: 'rates broth clarity and noodle chew to two decimal places',
    skin: SKIN.brown, identity: [0.26, 0.30, 0.38], secondary: [0.82, 0.84, 0.88], hair: [0.08, 0.07, 0.08], iris: [0.24, 0.22, 0.18],
    shoes: [0.20, 0.18, 0.18], pants: [0.12, 0.13, 0.16],
    params: { height: 1.06, build: 0.22, hairStyle: 3, headwear: 0, apron: 0, heldItem: 3, smile: 0.15, blush: 0, energy: 0.4 },
  },
  {
    id: 'npc_priya_student', slot: 111, district: 'npc_regulars', name: 'Priya', roleTitle: 'Grad Student',
    blurb: 'crams thesis notes over midnight shoyu bowls',
    skin: SKIN.brown, identity: [0.10, 0.62, 0.66], secondary: [0.84, 0.94, 0.94], hair: [0.06, 0.05, 0.08], iris: [0.22, 0.16, 0.14],
    shoes: [0.90, 0.46, 0.22], pants: [0.14, 0.16, 0.22],
    params: { height: 0.96, build: 0.66, hairStyle: 2, headwear: 0, apron: 0, heldItem: 3, smile: 0.7, energy: 0.65 },
  },
  {
    id: 'npc_sam_skater', slot: 112, district: 'npc_regulars', name: 'Sam', roleTitle: 'Street Skater',
    blurb: 'coasts down Shrewsbury Street straight to the ramen window',
    skin: SKIN.warm, identity: [0.96, 0.78, 0.14], secondary: [0.20, 0.20, 0.24], hair: [0.46, 0.30, 0.16], iris: [0.22, 0.52, 0.78],
    band: [0.16, 0.16, 0.22], shoes: [0.92, 0.24, 0.24], pants: [0.14, 0.16, 0.20],
    params: { height: 0.99, build: 0.25, hairStyle: 0, hairSpikiness: 1.3, headwear: 2, apron: 0, heldItem: 0, smile: 0.95, energy: 1.0, stride: 0.85 },
  },
  {
    id: 'npc_elena_artist', slot: 113, district: 'npc_regulars', name: 'Elena', roleTitle: 'Mural Artist',
    blurb: 'painted the giant golden rooster mural on the alley brick',
    skin: SKIN.olive, identity: [0.22, 0.42, 0.88], secondary: [0.96, 0.32, 0.64], hair: [0.22, 0.12, 0.26], iris: [0.34, 0.56, 0.82],
    band: [0.94, 0.26, 0.58], shoes: [0.94, 0.26, 0.58], pants: [0.14, 0.14, 0.20],
    params: { height: 1.0, build: 0.72, hairStyle: 1, headwear: 1, headbandTails: 1.0, apron: 0, heldItem: 0, smile: 0.9, energy: 0.85 },
  },
  {
    id: 'npc_marcus_musician', slot: 114, district: 'npc_regulars', name: 'Marcus', roleTitle: 'Acoustic Busker',
    blurb: 'plays warm lo-fi chords outside the storefront every Friday',
    skin: SKIN.deep, identity: [0.58, 0.14, 0.22], secondary: [0.88, 0.78, 0.66], hair: [0.06, 0.05, 0.05], iris: [0.28, 0.18, 0.12],
    band: [0.82, 0.58, 0.20], shoes: [0.68, 0.42, 0.20], pants: [0.14, 0.12, 0.12],
    params: { height: 1.10, shoulderWidth: 1.10, build: 0.18, hairStyle: 3, headwear: 3, apron: 0, heldItem: 0, smile: 0.75, energy: 0.55 },
  },

  // ---- 4. Delivery Couriers & Night Owls (5)
  {
    id: 'npc_kai_courier', slot: 115, district: 'npc_night', name: 'Kai', roleTitle: 'E-Bike Courier',
    blurb: 'delivers steaming tonkotsu across town in under nine minutes',
    skin: SKIN.warm, identity: [0.08, 0.78, 0.86], secondary: [0.94, 0.98, 1.0], hair: [0.10, 0.14, 0.22], iris: [0.12, 0.66, 0.80],
    band: [0.10, 0.24, 0.36], shoes: [0.08, 0.78, 0.86], pants: [0.10, 0.12, 0.16],
    params: { height: 1.02, build: 0.28, hairStyle: 0, hairSpikiness: 1.1, headwear: 2, apron: 0, heldItem: 0, smile: 0.8, energy: 1.0, stride: 0.8 },
  },
  {
    id: 'npc_zara_courier', slot: 116, district: 'npc_night', name: 'Zara', roleTitle: 'Midnight Runner',
    blurb: 'sprints rooftop shortcuts when the night market rushes',
    skin: SKIN.tan, identity: [0.96, 0.40, 0.22], secondary: [0.98, 0.88, 0.78], hair: [0.12, 0.08, 0.10], iris: [0.76, 0.36, 0.18],
    band: [0.16, 0.16, 0.22], shoes: [0.96, 0.40, 0.22], pants: [0.12, 0.12, 0.16],
    params: { height: 0.99, build: 0.62, hairStyle: 2, headwear: 1, headbandTails: 1.45, apron: 0, heldItem: 0, smile: 0.85, energy: 1.0, stride: 0.75 },
  },
  {
    id: 'npc_leo_nurse', slot: 117, district: 'npc_night', name: 'Leo', roleTitle: 'Night-Shift Nurse',
    blurb: 'stops in at 3 AM after hospital rounds for extra garlic',
    skin: SKIN.fair, identity: [0.42, 0.74, 0.94], secondary: [0.92, 0.96, 1.0], hair: [0.42, 0.30, 0.18], iris: [0.24, 0.50, 0.76],
    shoes: [0.92, 0.94, 0.96], pants: [0.28, 0.48, 0.66],
    params: { height: 1.04, build: 0.32, hairStyle: 3, headwear: 0, apron: 0, heldItem: 3, smile: 0.6, energy: 0.35 },
  },
  {
    id: 'npc_nina_dj', slot: 118, district: 'npc_night', name: 'Nina', roleTitle: 'Late-Night Radio DJ',
    blurb: 'broadcasts city-pop sets from the studio above the arcade',
    skin: SKIN.olive, identity: [0.52, 0.24, 0.92], secondary: [0.90, 0.82, 1.0], hair: [0.88, 0.86, 0.92], iris: [0.62, 0.32, 0.95],
    band: [0.16, 0.12, 0.26], shoes: [0.94, 0.26, 0.66], pants: [0.12, 0.10, 0.18],
    params: { height: 0.98, build: 0.7, hairStyle: 1, headwear: 2, apron: 0, heldItem: 0, smile: 0.9, energy: 0.95 },
  },
  {
    id: 'npc_viktor_guard', slot: 119, district: 'npc_night', name: 'Viktor', roleTitle: 'District Night Watch',
    blurb: 'keeps the lantern alley peaceful and never turns down gyoza',
    skin: SKIN.fair, identity: [0.14, 0.22, 0.34], secondary: [0.76, 0.80, 0.86], hair: [0.36, 0.34, 0.32], iris: [0.28, 0.40, 0.52],
    band: [0.10, 0.16, 0.26], shoes: [0.12, 0.12, 0.14], pants: [0.10, 0.13, 0.18],
    params: { height: 1.12, shoulderWidth: 1.22, build: 0.08, hairStyle: 3, headwear: 2, apron: 0, heldItem: 0, smile: 0.15, blush: 0, energy: 0.3 },
  },

  // ---- 5. Festival & VIP Guests (5)
  {
    id: 'npc_sara_mayor', slot: 120, district: 'npc_vip', name: 'Councilwoman Sara', roleTitle: 'Food-Fest Host',
    blurb: 'cuts the ribbon at the annual Worcester Ramen Festival',
    skin: SKIN.brown, identity: [0.14, 0.26, 0.56], secondary: [0.96, 0.82, 0.34], hair: [0.09, 0.07, 0.07], iris: [0.24, 0.18, 0.12],
    shoes: [0.18, 0.20, 0.32], pants: [0.12, 0.16, 0.28],
    params: { height: 1.03, build: 0.68, hairStyle: 2, headwear: 0, apron: 0, heldItem: 3, smile: 0.85, energy: 0.65 },
  },
  {
    id: 'npc_ren_champion', slot: 121, district: 'npc_vip', name: 'Ren', roleTitle: 'Slurp-Off Champion',
    blurb: 'undefeated three-time winner of the Golden Chicken challenge',
    skin: SKIN.warm, identity: [0.94, 0.70, 0.14], secondary: [0.98, 0.94, 0.82], hair: [0.14, 0.08, 0.12], iris: [0.82, 0.44, 0.10],
    band: [0.84, 0.14, 0.18], shoes: [0.84, 0.14, 0.18], pants: [0.14, 0.12, 0.14],
    params: { height: 1.04, shoulderWidth: 1.10, build: 0.20, hairStyle: 0, hairSpikiness: 1.45, headwear: 1, headbandTails: 1.5, apron: 1, heldItem: 2, smile: 1.0, energy: 1.0 },
  },
  {
    id: 'npc_bea_grandma', slot: 122, district: 'npc_vip', name: 'Grandma Bea', roleTitle: 'Neighborhood Legend',
    blurb: 'taught Master Kenji how to balance roasted sesame tare',
    skin: SKIN.fair, identity: [0.68, 0.24, 0.36], secondary: [0.96, 0.92, 0.86], hair: [0.86, 0.86, 0.90], iris: [0.30, 0.42, 0.56],
    shoes: [0.46, 0.22, 0.28], pants: [0.18, 0.16, 0.20],
    params: { height: 0.88, headSize: 1.18, build: 0.65, hairStyle: 3, headwear: 0, apron: 1, heldItem: 1, smile: 1.0, blush: 1, energy: 0.45 },
  },
  {
    id: 'npc_finn_tourist', slot: 123, district: 'npc_vip', name: 'Finn', roleTitle: 'Ramen Pilgrim',
    blurb: 'traveled three hundred miles with a checklist of secret toppings',
    skin: SKIN.fair, identity: [0.16, 0.64, 0.42], secondary: [0.94, 0.90, 0.76], hair: [0.76, 0.48, 0.20], iris: [0.20, 0.62, 0.40],
    band: [0.82, 0.52, 0.16], shoes: [0.58, 0.36, 0.18], pants: [0.28, 0.24, 0.18],
    params: { height: 1.01, build: 0.35, hairStyle: 3, headwear: 2, apron: 0, heldItem: 3, smile: 1.0, eyeSize: 1.15, energy: 0.95 },
  },
  {
    id: 'npc_chloe_idol', slot: 124, district: 'npc_vip', name: 'Chloe', roleTitle: 'Pop-Up Street Idol',
    blurb: 'livestreams surprise mini-concerts outside the ramen shop',
    skin: SKIN.fair, identity: [0.94, 0.34, 0.68], secondary: [0.99, 0.88, 0.94], hair: [0.96, 0.82, 0.42], iris: [0.86, 0.28, 0.62],
    band: [0.98, 0.76, 0.24], shoes: [0.96, 0.46, 0.76], pants: [0.22, 0.14, 0.24],
    params: { height: 0.95, headSize: 1.18, build: 0.78, hairStyle: 1, headwear: 1, headbandTails: 1.4, apron: 0, heldItem: 0, smile: 1.0, blush: 1, energy: 1.0 },
  },
];

export function npcMaterials(pr: NpcPreset): Record<string, MaterialDoc> {
  const mats = playerMaterials(pr);
  mats.skin = { ...mats.skin, color: pr.skin };
  return mats;
}

const FIRST_NPC = NPC_PRESETS[0];

export const animeNpc: Template = {
  id: 'anime_npc',
  version: 1,
  name: 'Anime NPC (25-character suite)',
  category: 'character',
  backend: 'procedural-template',
  description: 'Console-grade stylized anime NPCs with 25 presets across 5 Worcester / Ramen Time districts (kitchen, market, regulars, night owls, VIPs).',
  defaults: presetParams(FIRST_NPC),
  params: animePlayer.params,
  aliases: animePlayer.aliases,
  materials: () => npcMaterials(FIRST_NPC),
  // Always dispatch to the latest console-grade anime_player v9 geometry
  build: p => buildPlayer({ ...p, __templateVersion: animePlayer.version }),
  presets: NPC_PRESETS.map(pr => ({
    id: pr.id,
    name: `${pr.name} — ${pr.roleTitle}`,
    description: pr.blurb,
    params: presetParams(pr),
    materials: () => npcMaterials(pr),
  })),
};
