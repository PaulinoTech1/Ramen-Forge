// LEGACY: the first June-only template. Documents created with it are migrated
// in place to 'anime_player' (core/migrate.ts); this alias only keeps old
// revisions readable. It shares the player geometry exactly.
import { animePlayer, buildPlayer, playerMaterials, PLAYER_PRESETS, presetParams } from './anime_player';
import type { Template } from './types';

const JUNE = PLAYER_PRESETS[0];
const { hairStyle: _h, headwear: _w, heldItem: _i, ...juneDefaults } = presetParams(JUNE);
export const animeJune: Template = {
  id: 'anime_june', version: 2, name: 'June (legacy template)', category: 'character', backend: 'procedural-template', hidden: true,
  description: 'Superseded by the Anime player template (June preset).',
  defaults: { ...juneDefaults, spoon: 1 },
  params: [...animePlayer.params.filter(p => !['hairStyle', 'headwear', 'heldItem'].includes(p.key)), { key: 'spoon', label: 'Tasting spoon (0/1)', min: 0, max: 1, step: 1, group: 'Outfit' }],
  aliases: animePlayer.aliases,
  materials: () => playerMaterials(JUNE),
  build: p => buildPlayer({ ...presetParams(JUNE), ...p, heldItem: p.spoon >= 0.5 ? 1 : 0 }),
};
void _h; void _w; void _i;
