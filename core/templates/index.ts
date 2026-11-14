import type { Template } from './types';
import { animePlayer } from './anime_player';
import { animeJune } from './anime_june';
import { goldenChicken } from './golden_chicken';
import { ramenBowl } from './ramen_bowl';

export const TEMPLATES: Record<string, Template> = {
  [animePlayer.id]: animePlayer,
  [goldenChicken.id]: goldenChicken,
  [ramenBowl.id]: ramenBowl,
  [animeJune.id]: animeJune, // legacy alias (hidden)
};
export type { Template, ParamSpec, TemplatePreset } from './types';
