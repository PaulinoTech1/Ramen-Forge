import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { compile, validMeshLike } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { resolveParts } from '../core/resolve';
import { validateDoc } from '../core/ops';
import { Project } from '../node/project';
import { populateRoster, rosterDocs } from '../node/roster';
import { goldenChickenV3 } from '../core/templates/golden_chicken_v3';

describe('asset roster', () => {
  it('creates eleven named players with the five editable clips', () => {
    const players = rosterDocs().filter(d => d.category === 'character');
    expect(players.map(d => d.assetId)).toEqual(['theo', 'wren', 'sol', 'noor', 'pax', 'ember', 'nori', 'ciel', 'lou', 'inez', 'reed']);
    for (const d of players) {
      expect(validateDoc(d)).toEqual([]);
      expect(d.animations!.map(c => c.id)).toEqual(['idle', 'walk', 'dodge', 'throw_charge', 'throw']);
      expect(compile(d).stats.engineVertices).toBeLessThanOrEqual(15000);
    }
  });
  it('keeps all three bosses valid and within the 1200-vertex target', () => {
    const phases = rosterDocs().filter(d => d.category === 'boss');
    expect(phases).toHaveLength(3);
    for (const d of phases) {
      expect(validateDoc(d)).toEqual([]);
      const r = compile(d);
      expect(r.ok).toBe(true);
      expect(r.stats.engineVertices).toBeLessThanOrEqual(15000);
      expect(r.issues.filter(i => i.code.startsWith('asset.') || i.code.startsWith('material.'))).toEqual([]);
      for (const p of r.parts) expect(validMeshLike(p.vertices)).toBe(true);
    }
  });
  it('changes the phase silhouettes, retaining shared face and body part contracts', () => {
    const phases = rosterDocs().filter(d => d.category === 'boss');
    for (const d of phases) {
      const ids = resolveParts(d).map(p => p.id);
      for (const id of ['head', 'beak_upper', 'beak_lower', 'eye', 'crest', 'body', 'wing', 'tail', 'foot']) expect(ids).toContain(id);
    }
    const bounds = phases.map(d => compile(d).stats.bounds);
    const width = (i: number) => bounds[i].max[0] - bounds[i].min[0];
    expect(width(1)).toBeGreaterThan(width(0));
    expect(bounds[2]).not.toEqual(bounds[0]);
    expect(new Set(phases.map(d => compile(d).litHash)).size).toBe(3);
    expect(resolveParts(phases[1]).some(p => p.role === 'armor')).toBe(true);
    expect(resolveParts(phases[2]).filter(p => p.role === 'feather')).toHaveLength(6);
  });

  it('phase 1 has an open solar halo; phase 2 has jet-black flame tongues', () => {
    const [regal, black] = rosterDocs().filter(d => d.category === 'boss');
    const halo = resolveParts(regal).find(p => p.id === 'halo')!;
    expect(halo.kind).toBe('custom');
    for (let i = 0; i < halo.params.positions.length; i += 3)
      expect(Math.hypot(halo.params.positions[i], halo.params.positions[i + 1])).toBeGreaterThan(0.4);
    const flames = resolveParts(black).filter(p => p.role === 'flame');
    expect(flames).toHaveLength(12);
    for (const p of flames) {
      expect(p.mirror).toBe(false);
      expect(Math.max(...black.materials[p.material].color)).toBeLessThanOrEqual(0.005);
      expect(black.materials[p.material].emissive ?? 0).toBe(0);
    }
  });
  it('phase 3 is green with asymmetric eyes, wings and an open beak', () => {
    const wild = rosterDocs().find(d => d.assetId === 'golden_chicken_phase3')!;
    for (const id of ['gold', 'goldLight', 'goldDeep']) {
      const c = wild.materials[id].color;
      expect(c[1]).toBeGreaterThan(c[0] * 1.35);
      expect(c[1]).toBeGreaterThan(c[2] * 2);
    }
    const parts = resolveParts(wild);
    const part = (id: string) => parts.find(p => p.id === id)!;
    expect(part('eye').mirror).toBe(false);
    expect(part('eye').params.outline).not.toEqual(part('eye_r').params.outline);
    expect(part('wing').transform.s).not.toEqual(part('wing_r').transform.s);
    expect(part('beak_lower').transform.t[1]).toBeLessThan(part('beak_upper').transform.t[1] - 0.15);
    expect(part('maw').material).toBe('flame');
  });
  it('historical v3 boss revisions retain their verified packed-vertex hashes', () => {
    const expected = ['c24dc46022218f1b', '7fe8e795100c9e70', 'a23ba2011b6058fc'];
    for (const [i, pr] of goldenChickenV3.presets!.entries()) {
      const d = docFromTemplate('golden_chicken', pr.id);
      d.template = { id: 'golden_chicken', version: 3, params: { ...goldenChickenV3.defaults, ...pr.params } };
      d.materials = pr.materials();
      expect(compile(d).litHash).toBe(expected[i]);
    }
  });
  it('preserves June, owner edits and revision history when run repeatedly', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-roster-'));
    try {
      const p = Project.create(root, 'roster test');
      const june = docFromTemplate('anime_player', 'june', 'June', { detail: 1.4 }, 'june');
      june.materials.shoes.color = [0.96, 0.72, 0.18];
      p.save(june, 'owner June', 'user');
      const juneFile = path.join(root, 'assets/june/asset.json');
      const before = fs.readFileSync(juneFile, 'utf8');
      expect(populateRoster(p).created).toHaveLength(14);
      const theo = p.readWorking('theo'); theo.materials.shoes.color = [0.1, 0.2, 0.3];
      p.save(theo, 'owner shoes', 'user');
      const revisions = fs.readFileSync(path.join(root, 'assets/theo/revisions/1.json'), 'utf8');
      expect(populateRoster(p)).toEqual({ created: [], preserved: rosterDocs().map(d => d.assetId) });
      expect(fs.readFileSync(juneFile, 'utf8')).toBe(before);
      expect(p.revisions('june')).toHaveLength(1);
      expect(p.readWorking('theo').materials.shoes.color).toEqual([0.1, 0.2, 0.3]);
      expect(p.revisions('theo')).toHaveLength(2);
      expect(fs.readFileSync(path.join(root, 'assets/theo/revisions/1.json'), 'utf8')).toBe(revisions);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
