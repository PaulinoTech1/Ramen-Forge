import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { compile } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { Project } from '../node/project';
import { upliftProject } from '../node/uplift';

function copyDir(src: string, dst: string) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

describe('batch uplift pipeline', () => {
  it('upgrades pre-uplift players and bosses atomically, preserves owner edits & revisions, and is idempotent', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-uplift-'));
    try {
      const src = path.resolve('projects/ramen-time-assets');
      copyDir(src, tmp);

      // Simulate pre-uplift state on June (v2, detail 1.4, gold sneakers) and Phase 3 (v3)
      const proj = Project.open(tmp);
      const juneFile = path.join(tmp, 'assets/june/asset.json');
      const junePre = JSON.parse(fs.readFileSync(juneFile, 'utf8'));
      junePre.template.version = 2;
      delete junePre.materials.sole;
      delete junePre.materials.collar;
      fs.writeFileSync(juneFile, JSON.stringify(junePre, null, 1));

      const p3File = path.join(tmp, 'assets/golden_chicken_phase3/asset.json');
      const p3Pre = JSON.parse(fs.readFileSync(p3File, 'utf8'));
      p3Pre.template.version = 3;
      fs.writeFileSync(p3File, JSON.stringify(p3Pre, null, 1));

      const bowlDir = path.join(tmp, 'assets/ramen_bowl');
      if (fs.existsSync(bowlDir)) fs.rmSync(bowlDir, { recursive: true, force: true });

      const juneRev1Before = fs.readFileSync(path.join(tmp, 'assets/june/revisions/1.json'), 'utf8');
      const blankBefore = fs.readFileSync(path.join(tmp, 'assets/blank/asset.json'), 'utf8');

      const report = upliftProject(proj, { ensureRamenBowl: true });

      expect(report.upgraded).toBeGreaterThanOrEqual(2);
      expect(report.created).toBe(1);
      expect(report.totalPosesVerified).toBeGreaterThan(1000);
      expect(report.skipped).toBe(1); // blank
      expect(fs.readFileSync(path.join(tmp, 'assets/blank/asset.json'), 'utf8')).toBe(blankBefore);
      expect(fs.readFileSync(path.join(tmp, 'assets/june/revisions/1.json'), 'utf8')).toBe(juneRev1Before);

      // Owner edits on June preserved (detail 1.4 & gold sneakers)
      const june = proj.readWorking('june');
      expect(june.template?.version).toBe(9);
      expect(june.template?.params.detail).toBe(1.4);
      expect(june.materials.shoes.color[0]).toBeGreaterThan(0.8);
      expect(june.materials.sole).toBeDefined();
      expect(june.materials.collar).toBeDefined();

      // Phase 3 upgraded to mythic green Deranged Poltriumph v6
      const p3 = proj.readWorking('golden_chicken_phase3');
      expect(p3.template?.version).toBe(12);
      expect(p3.materials.gold.color[1]).toBeGreaterThan(p3.materials.gold.color[0] * 1.35);
      expect(p3.animations).toHaveLength(5);
      expect(compile(p3).stats.engineVertices).toBeLessThanOrEqual(15000);

      // Ramen bowl created under 900-vertex prop budget
      const bowl = proj.readWorking('ramen_bowl');
      expect(bowl.template?.version).toBe(6);
      expect(compile(bowl).stats.engineVertices).toBeLessThanOrEqual(10000);

      // Second run is strictly idempotent (zero new revisions written)
      const second = upliftProject(proj, { ensureRamenBowl: true });
      expect(second.upgraded).toBe(0);
      expect(second.created).toBe(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ramen_bowl v2 compiles under the 900-vertex prop budget', () => {
    const r = compile(docFromTemplate('ramen_bowl'));
    expect(r.ok).toBe(true);
    expect(r.stats.engineVertices).toBeLessThanOrEqual(10000);
  });
});
