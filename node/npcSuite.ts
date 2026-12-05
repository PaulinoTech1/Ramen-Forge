// Create the 25-NPC suite inside a Forge project. Existing assets are never
// overwritten; every pending NPC is validated before the first write.
import type { AssetDoc } from '../core/doc';
import { defaultPlayerClips } from '../core/anim';
import { compile, DEFAULT_SETTINGS, validMeshLike } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { validateDoc } from '../core/ops';
import { NPC_PRESETS } from '../core/templates/anime_npc';
import { Project } from './project';

export function npcSuiteDocs(): AssetDoc[] {
  return NPC_PRESETS.map(pr => {
    const d = docFromTemplate('anime_npc', pr.id, `${pr.name} (${pr.roleTitle})`, {}, pr.id);
    d.group = pr.district;
    d.tags = ['character', 'npc', pr.district, pr.id, 'anime'];
    d.animations = defaultPlayerClips();
    d.notes = `${pr.name} — ${pr.roleTitle}: ${pr.blurb}. Console-grade sculpted 3D NPC with 5 Spyro-tier expressive animation clips.`;
    return d;
  });
}

export function populateNpcSuite(project: Project): { created: string[]; preserved: string[]; totalVerts: number } {
  const candidates = npcSuiteDocs();
  const pending = candidates.filter(d => !project.exists(d.assetId));
  let totalVerts = 0;
  // Atomic preflight validation before any write
  for (const d of pending) {
    const errs = validateDoc(d);
    if (errs.length) throw new Error(`NPC validation failed for ${d.assetId}: ${errs.join('; ')}`);
    const r = compile(d, DEFAULT_SETTINGS);
    if (!r.ok || r.stats.engineVertices > r.stats.budget.targetVertices) {
      throw new Error(`NPC fails compilation or budget (${r.stats.engineVertices}/${r.stats.budget.targetVertices}): ${d.assetId}`);
    }
    for (const pt of r.parts) {
      if (!validMeshLike(pt.vertices)) throw new Error(`Invalid mesh on NPC ${d.assetId} part ${pt.partIds.join(',')}`);
    }
    totalVerts += r.stats.engineVertices;
  }
  for (const d of pending) {
    project.save(d, `Created NPC ${d.name} from anime_npc suite`, 'system');
  }
  return {
    created: pending.map(d => d.assetId),
    preserved: candidates.filter(d => project.exists(d.assetId) && !pending.includes(d)).map(d => d.assetId),
    totalVerts,
  };
}
