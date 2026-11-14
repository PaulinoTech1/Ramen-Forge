// In-place document migrations. The asset keeps its id, file and history;
// only the template reference and parameters are upgraded.
import type { AssetDoc } from './doc';
import { TEMPLATES } from './templates';

export function migrateDoc(doc: AssetDoc): { doc: AssetDoc; changed: string[] } {
  const changed: string[] = [];
  if (doc.template?.id === 'anime_june') {
    const { spoon, ...rest } = doc.template.params as Record<string, number>;
    const player = TEMPLATES.anime_player;
    doc = { ...doc, template: { id: 'anime_player', version: player.version, params: { ...player.defaults, ...rest, hairStyle: 0, headwear: 1, heldItem: spoon === 0 ? 0 : 1 } } };
    changed.push('template anime_june -> anime_player (June preset; same parts, ids and overrides)');
  }
  // every material a template part can reference must exist (e.g. switching the held item)
  if (doc.template && TEMPLATES[doc.template.id]) {
    const base = TEMPLATES[doc.template.id].materials();
    const missing = Object.keys(base).filter(k => !doc.materials[k]);
    if (missing.length) { doc = { ...doc, materials: { ...doc.materials, ...Object.fromEntries(missing.map(k => [k, base[k]])) } }; changed.push('added materials: ' + missing.join(', ')); }
  }
  return { doc, changed };
}
