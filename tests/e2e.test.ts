// End-to-end: project -> template asset -> natural-language revisions -> undo ->
// save revisions -> export -> compile + run against the REAL Ramen Time engine
// headers -> reopen and keep editing. Engine steps are skipped (and reported)
// when no engine checkout / compiler is available.
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Project } from '../node/project';
import { docFromTemplate } from '../core/create';
import { History } from '../core/ops';
import { interpret } from '../core/nl';
import { compile } from '../core/compile';
import { checkEngineRoot, exportPackage, findVsDevCmd, verifyAgainstEngine } from '../node/bridge';
import { parseObj } from '../node/obj';
import { fingerprint } from '../core/hash';

const ENGINE = process.env.RAMEN_ENGINE ?? path.resolve(__dirname, '..', 'engine-ref');
const engineAvailable = fs.existsSync(ENGINE) && checkEngineRoot(ENGINE).length === 0 && (process.platform !== 'win32' || !!findVsDevCmd());
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'forge-'));

describe('project storage', () => {
  it('creates, saves revisions, reopens and restores', () => {
    const root = tmp(); const p = Project.create(root, 'test');
    const d0 = docFromTemplate('ramen_bowl');
    const r1 = p.save(d0, 'create', 'user');
    expect(p.save(d0, 'same', 'user').rev).toBe(r1.rev); // unchanged content: no new revision
    const d1 = { ...d0, name: 'Bowl v2' }; const r2 = p.save(d1, 'rename', 'ai');
    expect(r2.rev).toBe(2);
    const reopened = Project.open(root);
    expect(reopened.readWorking('ramen_bowl').name).toBe('Bowl v2');
    expect(reopened.readRevision('ramen_bowl', 1)).toEqual(d0);
    expect(reopened.listAssets()[0].revisions).toBe(2);
    expect(fs.readFileSync(path.join(root, 'audit.log.jsonl'), 'utf8')).toContain('"type":"save"');
  });
  it('rejects path traversal and invalid documents', () => {
    const p = Project.create(tmp(), 't');
    expect(() => p.readWorking('../../etc')).toThrow();
    expect(() => p.save({ ...docFromTemplate('ramen_bowl'), assetId: '../x' } as any, 'x', 'user')).toThrow();
    expect(() => p.save({ ...docFromTemplate('ramen_bowl'), materials: { a: { id: 'b' } } } as any, 'x', 'user')).toThrow();
  });
  it('revision files are immutable (never overwritten)', () => {
    const root = tmp(); const p = Project.create(root, 't'); const d = docFromTemplate('ramen_bowl');
    p.save(d, 'a', 'user'); const f = path.join(root, 'assets', 'ramen_bowl', 'revisions', '1.json'); const before = fs.readFileSync(f, 'utf8');
    p.save({ ...d, name: 'changed' }, 'b', 'ai');
    expect(fs.readFileSync(f, 'utf8')).toBe(before);
  });
});

describe('OBJ import', () => {
  it('parses quads/negative indices and recomputes geometry', () => {
    const m = parseObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nf 1/1 2/2 3/3 4/4\nf -4 -2 -1\n');
    expect(m.indices.length).toBe(9);
  });
  it('rejects malformed input', () => {
    expect(() => parseObj('v 0 0 x\nf 1 2 3')).toThrow();
    expect(() => parseObj('v 0 0 0\nf 1 2 9')).toThrow();
    expect(() => parseObj('# nothing')).toThrow();
  });
});

describe('end-to-end workflow', () => {
  it.skipIf(!engineAvailable)('describe -> revise -> export -> verified against the real engine -> reopen', async () => {
    const root = tmp(); const p = Project.create(root, 'e2e');
    // 1-2. describe + generate: an editable template asset
    let doc = docFromTemplate('golden_chicken', 'golden_chicken_phase1', 'Golden Chicken Phase 1');
    p.save(doc, 'created', 'user');
    // 3. natural-language revisions, applied as validated ops with undo
    const h = new History();
    for (const req of ['make the crest taller and the beak slightly shorter', 'recolor the wings crimson', 'make him look more menacing']) {
      const r = interpret(req, doc); expect(r.ops.length).toBeGreaterThan(0);
      doc = h.apply(doc, r.ops, req, 'ai').doc; p.save(doc, `AI: ${req}`, 'ai');
    }
    const beforeUndo = doc; doc = h.undo(doc)!; expect(doc).not.toEqual(beforeUndo); doc = h.redo(doc)!; expect(doc).toEqual(beforeUndo);
    // 5-6. validate + optimize
    const r = compile(doc); expect(r.ok).toBe(true);
    // 7-9. export + verify against the engine
    const ex = exportPackage(doc, path.join(root, 'exports'), { revision: fingerprint(doc).slice(0, 8) });
    const v = await verifyAgainstEngine(ex.dir, ENGINE);
    expect(v.contract?.ok).toBe(true);
    expect(v.host?.ok).toBe(true);
    expect(v.host?.parsed?.hashOk).toBe(true);
    expect(v.verified).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(path.join(ex.dir, 'manifest.json'), 'utf8'));
    expect(manifest.compatibility.mesh).toBe('verified_host_harness');
    expect(manifest.compatibility.engineRender).toMatch(/not_captured/);
    for (const [rel, sha] of Object.entries(manifest.files)) expect(typeof sha).toBe('string'), expect(fs.existsSync(path.join(ex.dir, rel))).toBe(true);
    // 10. reopen and keep editing
    const again = Project.open(root).readWorking('golden_chicken_phase1');
    expect(again).toEqual(doc);
    expect(Project.open(root).revisions('golden_chicken_phase1').length).toBe(4);
  }, 300_000);
  it('export is deterministic across runs', () => {
    const a = tmp(), b = tmp(); const d = docFromTemplate('ramen_bowl');
    const ea = exportPackage(d, a, { revision: 'r1' }), eb = exportPackage(d, b, { revision: 'r1' });
    expect(ea.manifest.files['engine/ramen_bowl_model.h']).toBe(eb.manifest.files['engine/ramen_bowl_model.h']);
    expect(ea.compile.litHash).toBe(eb.compile.litHash);
  });
  it('refuses to export an asset with errors', () => {
    const d = docFromTemplate('ramen_bowl'); d.overrides.bowl = { material: 'missing' } as any;
    expect(() => exportPackage(d, tmp(), { revision: 'x' })).toThrow();
  });
});
