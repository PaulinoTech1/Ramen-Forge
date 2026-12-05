// In-place document migrations. The asset keeps its id, file and history;
// only the template reference and parameters are upgraded.
import type { AssetDoc } from './doc';
import { TEMPLATES } from './templates';
import { PLAYER_PRESETS, playerMaterials } from './templates/anime_player';
import { NPC_PRESETS, npcMaterials } from './templates/anime_npc';

export function migrateDoc(doc: AssetDoc): { doc: AssetDoc; changed: string[] } {
  const changed: string[] = [];
  if (doc.template?.id === 'anime_june') {
    const { spoon, ...rest } = doc.template.params as Record<string, number>;
    const player = TEMPLATES.anime_player;
    const preservedVersion = doc.template.version ?? 2;
    doc = { ...doc, template: { id: 'anime_player', version: preservedVersion, params: { ...player.defaults, ...rest, hairStyle: 0, headwear: 1, heldItem: spoon === 0 ? 0 : 1 } } };
    changed.push('template anime_june -> anime_player (June preset; same parts, ids and overrides)');
  }
  // every material a template part can reference must exist (e.g. switching the held item)
  if (doc.template && TEMPLATES[doc.template.id]) {
    const pr = doc.template.id === 'anime_player' ? PLAYER_PRESETS.find(x => x.id === doc.assetId) : undefined;
    const npc = doc.template.id === 'anime_npc' ? NPC_PRESETS.find(x => x.id === doc.assetId) : undefined;
    const base = pr ? playerMaterials(pr) : npc ? npcMaterials(npc) : TEMPLATES[doc.template.id].materials();
    const missing = Object.keys(base).filter(k => !doc.materials[k]);
    if (missing.length) { doc = { ...doc, materials: { ...doc.materials, ...Object.fromEntries(missing.map(k => [k, base[k]])) } }; changed.push('added materials: ' + missing.join(', ')); }
  }
  return { doc, changed };
}
