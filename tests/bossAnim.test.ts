import { describe, expect, it } from 'vitest';
import { compile, DEFAULT_SETTINGS, validMeshLike } from '../core/compile';
import { checkClip, sampleClip, maxPoseDiff, REST_POSE, REST_BOSS_POSE, supportsPoses } from '../core/anim';
import { defaultBossClips } from '../core/bossAnim';
import { frameTimes, bakeAnimation, decodeFrame } from '../core/animExport';
import { docFromTemplate } from '../core/create';
import { applyOps } from '../core/ops';

const boss = (phase: number) => {
  const id = 'golden_chicken_phase' + phase;
  return { ...docFromTemplate('golden_chicken', id, id, {}, id), animations: defaultBossClips(phase) };
};
describe('boss animation', () => {
  for (const phase of [1, 2, 3]) {
    it('phase ' + phase + ': distinct attacks, seamless idle and recoverable one-shots', () => {
      const d = boss(phase);
      expect(supportsPoses(d)).toBe(true);
      expect(d.animations).toHaveLength(phase === 2 ? 6 : 5);
      expect(new Set(d.animations.map(c => c.id)).size).toBe(phase === 2 ? 6 : 5);
      for (const c of d.animations) {
        expect(checkClip(c).filter(x => x.severity !== 'info')).toEqual([]);
        if (!c.loop) expect(maxPoseDiff(sampleClip(c, 0), sampleClip(c, c.duration))).toBeLessThan(1e-6);
        const hashes = new Set(frameTimes(c).map(t => compile(d, DEFAULT_SETTINGS, { pose: sampleClip(c, t) }).litHash));
        expect(hashes.size).toBeGreaterThan(1);
      }
    });
    it('phase ' + phase + ': every baked pose keeps topology and the boss vertex budget', () => {
      const d = boss(phase);
      const shapes = new Set<string>();
      for (const c of d.animations) for (const t of frameTimes(c)) {
        const r = compile(d, DEFAULT_SETTINGS, { pose: sampleClip(c, t) });
        expect(r.ok).toBe(true); expect(r.stats.engineVertices).toBeLessThanOrEqual(15000);
        expect(r.stats.bounds.min[1]).toBeGreaterThanOrEqual(-0.02);
        shapes.add(JSON.stringify(r.parts.map(p => p.vertices.length)));
        for (const p of r.parts) expect(validMeshLike(p.vertices)).toBe(true);
      }
      expect(shapes.size).toBe(1);
      const b = bakeAnimation(d, d.animations, DEFAULT_SETTINGS);
      for (let c = 0; c < b.clips.length; c++) for (const f of [0, 0.23, 0.5, 0.77, 1])
        for (const p of decodeFrame(b, c, b.clips[c].duration * f).parts) expect(validMeshLike(p.vertices)).toBe(true);
    });
  }
  it('black flames are present at rest and animate their own geometry', () => {
    const d = boss(2);
    const rest = compile(d);
    const flare = compile(d, DEFAULT_SETTINGS, { pose: { ...REST_POSE, boss: { ...REST_BOSS_POSE, flame: 1 } } });
    const flames = rest.parts.filter(p => p.partIds[0].startsWith('black_flame_'));
    expect(flames).toHaveLength(12);
    for (const p of flames) {
      expect(Math.max(...p.color)).toBeLessThanOrEqual(0.005);
      const next = flare.parts.find(x => x.partIds[0] === p.partIds[0])!;
      expect(next.vertices.length).toBe(p.vertices.length);
      expect(Array.from(next.vertices)).not.toEqual(Array.from(p.vertices));
    }
    const body = rest.parts.find(p => p.partIds[0] === 'body')!;
    expect(Array.from(flare.parts.find(p => p.partIds[0] === 'body')!.vertices)).toEqual(Array.from(body.vertices));
  });

  it('keeps phase 2 yellow with black reserved for the flame meshes and accents', () => {
    const d = boss(2);
    expect(d.materials.gold.color[0]).toBeGreaterThanOrEqual(0.95);
    expect(d.materials.gold.color[1]).toBeGreaterThanOrEqual(0.7);
    expect(d.materials.gold.color[2]).toBeLessThanOrEqual(0.15);
    expect(d.materials.goldLight.color[1]).toBeGreaterThanOrEqual(0.85);
    expect(Math.max(...d.materials.flame.color)).toBeLessThanOrEqual(0.005);
  });
  it('provides a fire-only loop with substantial tip motion and an unchanged yellow body', () => {
    const d = boss(2), c = d.animations.find(c => c.id === 'black_flame_loop')!;
    expect(c.loop).toBe(true);
    const low = compile(d, DEFAULT_SETTINGS, { pose: sampleClip(c, 0) });
    const high = compile(d, DEFAULT_SETTINGS, { pose: sampleClip(c, 0.62) });
    const body = (r: ReturnType<typeof compile>) => Array.from(r.parts.find(p => p.partIds[0] === 'body')!.vertices);
    expect(body(low)).toEqual(body(high));
    let maxTipTravel = 0;
    for (const p of low.parts.filter(p => p.partIds[0].startsWith('black_flame_'))) {
      const next = high.parts.find(q => q.partIds[0] === p.partIds[0])!;
      for (let i = 0; i < p.vertices.length; i += 9)
        maxTipTravel = Math.max(maxTipTravel, Math.hypot(...[0, 1, 2].map(k => next.vertices[i + k] - p.vertices[i + k])));
    }
    expect(maxTipTravel).toBeGreaterThan(0.4);
  });
  it('preserves the previously verified v4 static mesh and flame pose hashes', () => {
    const d = boss(2);
    d.template!.version = 4;
    const old = { gold: [0.33, 0.23, 0.1], goldLight: [0.65, 0.41, 0.12], goldDeep: [0.075, 0.052, 0.036],
      crest: [0.075, 0.018, 0.025], beak: [0.72, 0.45, 0.12], leg: [0.3, 0.19, 0.07] };
    for (const [id, color] of Object.entries(old)) d.materials[id].color = color as [number, number, number];
    d.materials.gold.roughness = 0.45; d.materials.gold.metalness = 0.25;
    expect(compile(d).litHash).toBe('ff2a23b6f9ebee4b');
    expect(compile(d, DEFAULT_SETTINGS, { pose: sampleClip(d.animations[0], 0.45) }).litHash).toBe('c6df6150fcc9a180');
  });
  it('boss pose channels interpolate and reject non-finite or out-of-range edits', () => {
    const d = boss(2);
    const c = d.animations[0];
    expect(sampleClip(c, 0.225).boss!.flame).toBeCloseTo(0.5);
    expect(() => applyOps(d, [{ op: 'set', path: ['animations', 0, 'keys', 0, 'pose', 'boss', 'flame'], value: 2 }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['animations', 0, 'keys', 0, 'pose', 'boss', 'wingL'], value: NaN }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['animations', 0, 'keys', 0, 'pose', 'boss'], value: null }])).toThrow();
  });
});
