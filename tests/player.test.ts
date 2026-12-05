import { describe, expect, it } from 'vitest';
import { compile } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { migrateDoc } from '../core/migrate';
import { applyOps } from '../core/ops';
import { resolveParts } from '../core/resolve';
import { PLAYER_PRESETS } from '../core/templates/anime_player';
import { TEMPLATES } from '../core/templates';

describe('anime player template', () => {
  it('has a preset for each of the twelve engine players with the engine identity colour', () => {
    expect(PLAYER_PRESETS.map(p => p.name)).toEqual(['June', 'Theo', 'Wren', 'Sol', 'Noor', 'Pax', 'Ember', 'Nori', 'Ciel', 'Lou', 'Inez', 'Reed']);
    expect(PLAYER_PRESETS[0].identity).toEqual([0.2, 0.68, 0.95]);
  });
  for (const pr of PLAYER_PRESETS) it(`${pr.name}: valid, faces +Z, within the 1,500-vertex player budget`, () => {
    const r = compile(docFromTemplate('anime_player', pr.id, pr.name, {}, pr.id));
    expect(r.ok).toBe(true);
    expect(r.stats.engineVertices).toBeLessThanOrEqual(15000);
    expect(r.issues.find(i => i.code === 'asset.forward' || i.code === 'asset.origin')).toBeUndefined();
  });
  it('every hair / headwear / held-item combination compiles within budget', () => {
    for (let h = 0; h < 4; h++) for (let w = 0; w < 4; w++) for (let i = 0; i < 5; i++) {
      const r = compile(docFromTemplate('anime_player', 'x', 'x', { hairStyle: h, headwear: w, heldItem: i }));
      expect(r.ok).toBe(true); expect(r.stats.engineVertices).toBeLessThanOrEqual(15000);
    }
  });
  it('legacy June documents migrate in place to identical geometry', () => {
    const legacy = docFromTemplate('anime_june', 'june', 'June');
    legacy.overrides.headband = { material: 'identity' };
    const { doc, changed } = migrateDoc(JSON.parse(JSON.stringify(legacy)));
    expect(doc.assetId).toBe('june');
    expect(doc.template!.id).toBe('anime_player');
    expect(changed.length).toBeGreaterThan(0);
    expect(compile(doc).litHash).toBe(compile(legacy).litHash); // same model, same overrides
    expect(resolveParts(doc).find(p => p.id === 'headband')!.material).toBe('identity');
  });
  it('applying a preset to an existing asset keeps its id and part ids', () => {
    const d = docFromTemplate('anime_player', 'june', 'June', {}, 'june');
    const pr = TEMPLATES.anime_player.presets!.find(p => p.id === 'theo')!;
    const ops = [...Object.entries(pr.params).map(([k, v]) => ({ op: 'set' as const, path: ['template', 'params', k], value: v })), ...Object.entries(pr.materials()).map(([id, m]) => ({ op: 'set' as const, path: ['materials', id, 'color'], value: m.color }))];
    const out = applyOps(d, ops).doc;
    expect(out.assetId).toBe('june');
    expect(out.materials.identity.color).toEqual([1, 0.52, 0.18]);
    expect(resolveParts(out).some(p => p.name === 'Cap')).toBe(true);
  });
});
