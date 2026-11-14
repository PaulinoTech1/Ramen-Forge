import { describe, expect, it } from 'vitest';
import { blob, box, cylinder, extrude, lathe, tube, polygon } from '../core/geom';
import { compile, compilePartGeometry, signedVolume, transformMatrix, validMeshLike, packLit } from '../core/compile';
import { cppFloat, generateCpp } from '../core/cpp';
import { docFromTemplate } from '../core/create';
import { newDoc, type PartDoc } from '../core/doc';
import { applyOps, History, validateDoc } from '../core/ops';
import { interpret } from '../core/nl';
import { atlasHash, texHash } from '../core/atlas';
import { ENGINE } from '../core/engineContract';
import { TEMPLATES } from '../core/templates';
import { resolveParts } from '../core/resolve';

const part = (kind: PartDoc['kind'], params: any, extra: Partial<PartDoc> = {}): PartDoc => ({ id: 'p', name: 'p', kind, params, transform: { t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }, material: 'default', ...extra });
const I = transformMatrix({ t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] });

describe('generators', () => {
  const closed: [string, PartDoc][] = [
    ['box', part('box', { w: 1, h: 2, d: 3 })],
    ['blob', part('blob', { rx: 1, ry: 0.5, rz: 0.7, lat: 6, lon: 9 })],
    ['superellipsoid', part('blob', { rx: 1, ry: 1, rz: 1, e1: 0.3, e2: 0.3 })],
    ['lathe', part('lathe', { profile: [[0, 0], [0.5, 0.2], [0.4, 1], [0, 1.2]], segments: 10 })],
    ['capped cylinder', part('cylinder', { rTop: 0.3, rBottom: 0.5, h: 1, segments: 8 })],
    ['tube', part('tube', { path: [[0, 0, 0], [0, 1, 0.3], [0.4, 2, 0]], radii: [0.2, 0.1], sides: 6 })],
    ['extrude', part('extrude', { outline: polygon(5, 0.5, 0.5, 0.5), depth: 0.2 })],
    ['extrude cw', part('extrude', { outline: polygon(6, 0.5).reverse(), depth: 0.2 })],
  ];
  for (const [name, p] of closed) it(`${name}: outward winding, valid engine mesh, no flipped faces`, () => {
    const g = compilePartGeometry(p, I, 1);
    expect(g.corners.length % (3 * ENGINE.meshVertexFloats)).toBe(0);
    expect(signedVolume(g.corners)).toBeGreaterThan(0);
    expect(validMeshLike(g.corners)).toBe(true);
    expect(g.flipped).toBe(0);
    expect(g.nonFinite).toBe(0);
  });
  it('mirroring keeps outward winding', () => {
    const g = compilePartGeometry(part('blob', { rx: 0.3, ry: 0.3, rz: 0.3 }, { mirror: true, transform: { t: [1, 0, 0], r: [10, 20, 30], s: [1, 2, 1] } }), transformMatrix({ t: [1, 0, 0], r: [10, 20, 30], s: [1, 2, 1] }), 1);
    expect(signedVolume(g.corners)).toBeGreaterThan(0);
    expect(g.flipped).toBe(0);
  });
  it('negative scale flips triangles back to outward', () => {
    const m = transformMatrix({ t: [0, 0, 0], r: [0, 0, 0], s: [-1, 1, 1] });
    expect(signedVolume(compilePartGeometry(part('box', { w: 1, h: 1, d: 1 }), m, 1).corners)).toBeGreaterThan(0);
  });
  it('source vertices are distinct from expanded engine vertices', () => {
    const b = blob({ rx: 1, ry: 1, rz: 1, lat: 8, lon: 12 });
    const g = compilePartGeometry(part('blob', { rx: 1, ry: 1, rz: 1, lat: 8, lon: 12 }), I, 1);
    expect(g.sourceVertices).toBe(b.positions.length / 3);
    expect(g.corners.length / ENGINE.meshVertexFloats).toBe(b.indices.length);
    expect(g.corners.length / ENGINE.meshVertexFloats).toBeGreaterThan(g.sourceVertices);
  });
  it('degenerate triangles are removed and counted', () => {
    const g = compilePartGeometry(part('custom', { positions: [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2, 3, 4, 5], uvs: [] }), I, 1);
    expect(g.degenerate).toBe(1);
    expect(g.corners.length / ENGINE.meshVertexFloats).toBe(3);
  });
  it('out-of-range UVs are clamped and reported', () => {
    const g = compilePartGeometry(part('custom', { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], uvs: [0, 0, 2, 0, 0, -1] }), I, 1);
    expect(g.uvClamped).toBe(2);
    expect(validMeshLike(g.corners)).toBe(true);
  });
  it('flat shading uses face normals; smooth welds UV seams', () => {
    const flat = compilePartGeometry(part('blob', { rx: 1, ry: 1, rz: 1 }, { smoothAngle: 0 }), I, 1).corners;
    const smooth = compilePartGeometry(part('blob', { rx: 1, ry: 1, rz: 1 }, { smoothAngle: 80 }), I, 1).corners;
    // smooth sphere normals ~ radial direction
    let maxErr = 0;
    for (let i = 0; i < smooth.length; i += 9) { const l = Math.hypot(smooth[i], smooth[i + 1], smooth[i + 2]); maxErr = Math.max(maxErr, Math.abs(smooth[i] / l - smooth[i + 3])); }
    expect(maxErr).toBeLessThan(0.12);
    expect(flat[3]).toBeCloseTo(flat[12], 5); // corners of a face share the normal
  });
  it('lathe, tube, cylinder and extrude produce UVs in 0..1', () => {
    for (const m of [lathe({ profile: [[0, 0], [1, 1]], capTop: true }), tube({ path: [[0, 0, 0], [1, 0, 0]], radii: [0.1] }), cylinder({ rTop: 1, rBottom: 1, h: 1 }), extrude({ outline: polygon(5, 1), depth: 1 }), box({ w: 1, h: 1, d: 1 })])
      expect(m.uvs.every(u => u >= 0 && u <= 1)).toBe(true);
  });
});

describe('compiler', () => {
  it('every template compiles without errors and is deterministic', () => {
    for (const id of Object.keys(TEMPLATES)) {
      const a = compile(docFromTemplate(id)), b = compile(docFromTemplate(id));
      expect(a.issues.filter(i => i.severity === 'error')).toEqual([]);
      expect(a.litHash).toBe(b.litHash);
      expect(generateCpp(a, { revision: 'x' }).header).toBe(generateCpp(b, { revision: 'x' }).header);
    }
  });
  it('reports triangle-list cost, not only source vertices', () => {
    const r = compile(docFromTemplate('golden_chicken'));
    expect(r.stats.engineVertices).toBe(r.stats.triangles * 3);
    expect(r.stats.gpuBytes).toBe(r.stats.engineVertices * 60);
    expect(r.stats.perFrameUploadBytes).toBe(r.stats.gpuBytes); // boss draws on the dynamic path
  });
  it('golden chicken stays inside the boss hard budget and faces +Z', () => {
    const r = compile(docFromTemplate('golden_chicken'));
    expect(r.stats.engineVertices).toBeLessThanOrEqual(r.stats.budget.hardVertices);
    expect(r.issues.find(i => i.code === 'asset.forward')).toBeUndefined();
    expect(r.issues.find(i => i.code === 'asset.origin')).toBeUndefined();
    expect(r.stats.bounds.min[1]).toBeGreaterThanOrEqual(-0.05);
  });
  it('flags unsupported material features instead of dropping them', () => {
    const doc = docFromTemplate('ramen_bowl');
    doc.materials.broth.opacity = 0.5; doc.materials.broth.emissive = 0.3;
    const r = compile(doc);
    expect(r.issues.map(i => i.code)).toEqual(expect.arrayContaining(['material.opacity_unsupported', 'material.emissive_unsupported']));
    expect(r.differences.join(' ')).toMatch(/opaque/);
  });
  it('missing material is an error', () => {
    const doc = newDoc('t', 't', 'prop'); doc.parts.push(part('box', { w: 1, h: 1, d: 1 }, { material: 'nope' }));
    expect(compile(doc).ok).toBe(false);
  });
  it('rejects assets over the static cache limit', () => {
    const doc = newDoc('huge', 'huge', 'environment');
    for (let i = 0; i < 12; i++) doc.parts.push(part('blob', { rx: 1, ry: 1, rz: 1, lat: 60, lon: 60 }, { id: `b${i}`, transform: { t: [i, 1, 0], r: [0, 0, 0], s: [1, 1, 1] } }));
    const r = compile(doc);
    expect(r.ok).toBe(false);
    expect(r.issues.map(i => i.code)).toContain('engine.cache_limit');
  });
  it('LOD factor reduces cost and stays valid', () => {
    const full = compile(docFromTemplate('ramen_bowl')), lod = compile(docFromTemplate('ramen_bowl'), { lodFactor: 0.5, mergeByMaterial: false });
    expect(lod.stats.triangles).toBeLessThan(full.stats.triangles);
    expect(lod.ok).toBe(true);
  });
  it('merge by material reduces parts and keeps vertex count', () => {
    const a = compile(docFromTemplate('ramen_bowl')), b = compile(docFromTemplate('ramen_bowl'), { lodFactor: 1, mergeByMaterial: true });
    expect(b.stats.parts).toBeLessThan(a.stats.parts);
    expect(b.stats.engineVertices).toBe(a.stats.engineVertices);
  });
  it('packLit matches the LitVertex layout', () => {
    const r = compile(docFromTemplate('ramen_bowl')); const p = r.parts[0]; const lit = packLit(p);
    expect(lit.length / 15).toBe(p.vertices.length / 9);
    expect(lit[6]).toBe(p.color[0]); expect(lit[12]).toBe(p.textureSlot); expect(lit[13]).toBe(p.roughness);
  });
  it('malformed template params are reported, not thrown', () => {
    const doc = docFromTemplate('golden_chicken'); (doc.template as any).id = 'nope';
    expect(compile(doc).ok).toBe(false);
  });
});

describe('C++ codegen', () => {
  it('float literals round-trip float32 exactly', () => {
    for (const x of [0, 1, -1, 0.1, 1 / 3, 123.456, 1e-7, -2.5e-5, Math.PI, 0.85]) {
      const s = cppFloat(x); expect(s.endsWith('f')).toBe(true);
      expect(Math.fround(Number(s.slice(0, -1)))).toBe(Math.fround(x));
    }
  });
  it('emits a build function and index arrays', () => {
    const r = compile(docFromTemplate('ramen_bowl')); const c = generateCpp(r, { revision: 'abc' });
    expect(c.functionName).toBe('buildRamenBowl');
    expect(c.header).toContain('inline Model buildRamenBowl()');
    expect(c.uniqueVertices).toBeLessThan(r.stats.engineVertices);
  });
});

describe('ops, undo/redo', () => {
  it('undo restores the exact document; redo re-applies', () => {
    const d0 = docFromTemplate('golden_chicken'); const h = new History();
    const { doc: d1 } = h.apply(d0, [{ op: 'set', path: ['template', 'params', 'crestHeight'], value: 1.5 }, { op: 'set', path: ['overrides', 'wing', 'material'], value: 'crest' }], 'edit');
    expect(resolveParts(d1).find(p => p.id === 'wing')!.material).toBe('crest');
    const back = h.undo(d1)!; expect(back).toEqual(d0);
    const again = h.redo(back)!; expect(again).toEqual(d1);
  });
  it('rejects edits outside whitelisted roots and invalid values', () => {
    const d = docFromTemplate('golden_chicken');
    expect(() => applyOps(d, [{ op: 'set', path: ['assetId'], value: 'x' }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['overrides', '__proto__', 'x'], value: 1 }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['template', 'params', 'crestHeight'], value: 99 }])).toThrow();
    expect(() => applyOps(d, [{ op: 'set', path: ['materials', 'gold', 'color'], value: 'red' }])).toThrow();
  });
  it('add/remove part round trip', () => {
    const d0 = newDoc('a', 'a', 'prop'); const h = new History();
    const { doc: d1 } = h.apply(d0, [{ op: 'addPart', part: part('box', { w: 1, h: 1, d: 1 }) }], 'add');
    const { doc: d2 } = h.apply(d1, [{ op: 'removePart', id: 'p' }], 'rm');
    expect(d2.parts.length).toBe(0); expect(h.undo(d2)!.parts.length).toBe(1);
  });
  it('validateDoc catches malformed files', () => {
    expect(validateDoc({} as any).length).toBeGreaterThan(0);
    expect(validateDoc(docFromTemplate('ramen_bowl'))).toEqual([]);
  });
});

describe('natural language', () => {
  const d = docFromTemplate('golden_chicken');
  const apply = (text: string, doc = d, sel: string[] = []) => { const r = interpret(text, doc, sel); return { ...r, doc: applyOps(doc, r.ops).doc }; };
  it('maps proportions to template params', () => {
    const r = apply('Make the crest taller and the beak slightly shorter');
    expect(r.doc.template!.params.crestHeight).toBeGreaterThan(1);
    expect(r.doc.template!.params.beakLength).toBeLessThan(1);
    expect(r.doc.template!.params.beakLength).toBeGreaterThan(0.85);
    expect(r.unhandled).toEqual([]);
  });
  it('recolours a named component without touching others', () => {
    const r = apply('recolor the wings crimson');
    const parts = resolveParts(r.doc);
    const wing = parts.find(p => p.id === 'wing')!, tail = parts.find(p => p.id === 'tail')!;
    expect(r.doc.materials[wing.material].color).toEqual([0.7, 0.05, 0.12]);
    expect(r.doc.materials[tail.material].color).toEqual(d.materials.goldDeep.color); // tail shared the wing material
  });
  it('expression words use the parameter direction', () => {
    expect(apply('make him look more menacing').doc.template!.params.fierceness).toBeGreaterThan(0.6);
    expect(apply('make it look friendly').doc.template!.params.fierceness).toBeLessThan(0.6);
  });
  it('removes and restores toggles', () => {
    const r1 = apply('remove the halo'); expect(r1.doc.template!.params.halo).toBe(0);
    expect(apply('add a halo', r1.doc).doc.template!.params.halo).toBe(1);
  });
  it('reduces polygon count via detail', () => {
    const r = apply('reduce the polygon count');
    expect(compile(r.doc).stats.triangles).toBeLessThan(compile(d).stats.triangles);
  });
  it('repeated revisions accumulate', () => {
    let doc = d; for (let i = 0; i < 3; i++) doc = apply('make the tail bigger', doc).doc;
    expect(doc.template!.params.tailHeight).toBeGreaterThan(1.8 - 1e-9);
  });
  it('reports what it cannot do', () => {
    const r = interpret('compose a sonnet about broth', d);
    expect(r.ops).toEqual([]); expect(r.unhandled.length).toBe(1);
  });
  it('acts on the selection for pronouns', () => {
    const r = apply('make it gold', d, ['crest']);
    const crest = resolveParts(r.doc).find(p => p.id === 'crest')!;
    expect(r.doc.materials[crest.material].color).toEqual([0.96, 0.72, 0.18]);
  });
});

describe('engine atlas port', () => {
  it('hash matches the C++ buildAlbedoAtlas (recorded from the engine contract probe)', () => {
    expect(texHash(63, 63, 11)).toBeGreaterThanOrEqual(0);
    expect(atlasHash()).toBe('7e6a6c2f7617efe2');
  });
});
