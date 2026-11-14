// Create missing art assets only. Existing files, including June, are never saved.
import type { AssetDoc } from '../core/doc';
import { defaultPlayerClips } from '../core/anim';
import { defaultBossClips } from '../core/bossAnim';
import { compile } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { PLAYER_PRESETS } from '../core/templates/anime_player';
import { goldenChicken } from '../core/templates/golden_chicken';
import { Project } from './project';

export function rosterDocs(): AssetDoc[] {
  const players = PLAYER_PRESETS.filter(p => p.id !== 'june').map(p => {
    const d = docFromTemplate('anime_player', p.id, p.name, {}, p.id);
    d.group = 'players'; d.tags = ['character', 'player', p.id, 'anime'];
    d.animations = defaultPlayerClips();
    d.notes = 'Player ' + (p.slot + 1) + ': ' + p.blurb + '. Identity and secondary palette follow the reference player roster. Five editable clips; walk foot sliding remains an authoring limitation.';
    return d;
  });
  const bosses = goldenChicken.presets!.map((p, i) => {
    const d = docFromTemplate('golden_chicken', p.id, p.name, {}, p.id);
    d.group = 'golden_chicken';
    d.animations = defaultBossClips(i + 1);
    if (i) d.variantOf = 'golden_chicken_phase1';
    d.tags = ['boss', 'golden_chicken', 'phase' + (i + 1)];
    d.notes = p.description + (i === 1 ? ' Six editable clips, including a dedicated continuous black-flame loop.' : ' Five editable clips (idle and four attacks).') + ' Owner-approved regal gold / jet-black flame / deranged green art direction. Visual choreography only; no projectile or damage simulation, effects system or game integration. Flames are solid geometry, not emissive.';
    return d;
  });
  return [...players, ...bosses];
}

export function populateRoster(project: Project): { created: string[]; preserved: string[] } {
  const candidates = rosterDocs();
  const pending = candidates.filter(d => !project.exists(d.assetId));
  // Validate the complete batch before the first write.
  for (const d of pending) {
    const r = compile(d);
    if (!r.ok || r.stats.engineVertices > r.stats.budget.targetVertices)
      throw new Error('Roster asset fails compilation or target budget: ' + d.assetId);
  }
  for (const d of pending) project.save(d, 'Created ' + d.name + ' from shared template', 'system');
  return { created: pending.map(d => d.assetId), preserved: candidates.filter(d => project.exists(d.assetId) && !pending.includes(d)).map(d => d.assetId) };
}
