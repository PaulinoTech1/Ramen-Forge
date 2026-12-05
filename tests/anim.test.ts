import { describe, expect, it } from 'vitest';
import { compile, validMeshLike } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { checkClip, defaultPlayerClips, sampleClip, REST_POSE } from '../core/anim';
import { bakeAnimation, decodeFrame, decodedLitHash, frameTimes, generateAnimCpp } from '../core/animExport';
import { applyOps, validateDoc } from '../core/ops';
import { migrateDoc } from '../core/migrate';
import { DEFAULT_SETTINGS } from '../core/compile';
import { PLAYER_PRESETS } from '../core/templates/anime_player';

const june = () => docFromTemplate('anime_player', 'june', 'June', {}, 'june');

describe('player animation', () => {
  it('starter clips are valid: no errors, loops seamless, no root motion', () => {
    for (const c of defaultPlayerClips()) expect(checkClip(c).filter(x => x.severity !== 'info')).toEqual([]);
  });
  it('every pose keeps one topology and passes the engine mesh rules, for every preset', () => {
    for (const pr of PLAYER_PRESETS) {
      const d = docFromTemplate('anime_player', pr.id, pr.name, {}, pr.id);
      for (const c of defaultPlayerClips()) {
        const counts = new Set<number>();
        for (const t of frameTimes(c)) { const r = compile(d, DEFAULT_SETTINGS, { pose: sampleClip(c, t) }); expect(r.ok).toBe(true); counts.add(r.stats.engineVertices); for (const p of r.parts) expect(validMeshLike(p.vertices)).toBe(true); }
        expect(counts.size).toBe(1);
        expect([...counts][0]).toBeLessThanOrEqual(15000);
      }
    }
  });
  it('feet stay on or above the ground and the body never leaves the rig', () => {
    for (const c of defaultPlayerClips()) for (const t of frameTimes(c)) {
      const b = compile(june(), DEFAULT_SETTINGS, { pose: sampleClip(c, t) }).stats.bounds;
      expect(b.min[1]).toBeGreaterThan(-0.02);
      expect(Math.max(...b.max.map(Math.abs), ...b.min.map(Math.abs))).toBeLessThan(2.2);
    }
  });
  it('one-shot clips that end displaced are rejected as root motion', () => {
    const c = defaultPlayerClips().find(x => x.id === 'dodge')!;
    const bad = { ...c, keys: [...c.keys.slice(0, -1), { t: c.duration, pose: { ...REST_POSE, root: [0.3, 0, 0] as [number, number, number] } }] };
    expect(checkClip(bad).some(x => x.severity === 'error' && /Root motion/.test(x.message))).toBe(true);
  });
  it('baked keyframes decode to valid engine meshes and the decode is deterministic', () => {
    const d = june(); const clips = defaultPlayerClips();
    const b = bakeAnimation(d, clips, DEFAULT_SETTINGS);
    for (let ci = 0; ci < b.clips.length; ci++) for (const t of [0, b.clips[ci].duration * 0.37, b.clips[ci].duration]) for (const p of decodeFrame(b, ci, t).parts) expect(validMeshLike(p.vertices)).toBe(true);
    expect(decodedLitHash(b, 0, 0)).toBe(decodedLitHash(bakeAnimation(d, clips, DEFAULT_SETTINGS), 0, 0));
    const cpp = generateAnimCpp('june', b, { revision: 'x', checkHash: decodedLitHash(b, 0, 0) });
    expect(cpp.header).toContain('inline Model poseJune(int clip,float seconds)');
    expect(cpp.warnings).toEqual([]);
  });
  it('clips live in the asset document and are validated like any edit', () => {
    const d = applyOps(june(), [{ op: 'set', path: ['animations'], value: defaultPlayerClips() }]).doc;
    expect(validateDoc(d)).toEqual([]);
    expect(() => applyOps(d, [{ op: 'set', path: ['animations', 0, 'duration'], value: -1 }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['animations', 1, 'keys', 0, 'pose', 'lean'], value: 'x' }])).toThrow();
  });
  it('older player files gain the egg material on load', () => {
    const d = june(); delete (d.materials as any).egg;
    expect(migrateDoc(d).doc.materials.egg).toBeDefined();
  });
});
