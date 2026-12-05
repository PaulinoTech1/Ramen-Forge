// Structured, validated, invertible asset edits. Every change, whether from the
// inspector, a gizmo or an AI provider, is an Op list; applying it yields the
// new document, the inverse ops (undo) and a human-readable diff.
import type { AssetDoc, MaterialDoc, PartDoc } from './doc';
import { ASSET_ID_RE } from './doc';
import { TEMPLATES } from './templates';
import { BOSS_FIELDS, EXPRESSIVE_FIELDS } from './anim';

export type Path = (string | number)[];
export type Op =
  | { op: 'set'; path: Path; value: unknown }
  | { op: 'addPart'; part: PartDoc; index?: number }
  | { op: 'removePart'; id: string }
  | { op: 'addMaterial'; material: MaterialDoc }
  | { op: 'removeMaterial'; id: string };

export interface DiffEntry { path: string; before: unknown; after: unknown }
export interface ApplyResult { doc: AssetDoc; inverse: Op[]; diff: DiffEntry[] }

const ROOTS = new Set(['template', 'overrides', 'materials', 'partsById', 'name', 'tags', 'notes', 'category', 'group', 'animations']);
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

export class OpError extends Error {}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function container(doc: any, path: Path, create: boolean): { parent: any; key: string | number } {
  if (!path.length || !ROOTS.has(String(path[0]))) throw new OpError(`Path root not editable: ${path.join('.')}`);
  for (const k of path) if (FORBIDDEN.has(String(k))) throw new OpError('Forbidden path segment');
  let cur: any = doc; let start = 0;
  if (path[0] === 'partsById') {
    const p = doc.parts.find((x: PartDoc) => x.id === path[1]);
    if (!p) throw new OpError(`No user part '${String(path[1])}'`);
    cur = p; start = 2;
    if (path.length === 2) throw new OpError('Use addPart/removePart for whole parts');
  }
  for (let i = start; i < path.length - 1; i++) {
    const k = path[i];
    if (cur[k] === undefined || cur[k] === null) { if (!create) return { parent: undefined, key: path[path.length - 1] }; cur[k] = typeof path[i + 1] === 'number' ? [] : {}; }
    cur = cur[k];
    if (typeof cur !== 'object') throw new OpError(`Path passes through a value: ${path.join('.')}`);
  }
  return { parent: cur, key: path[path.length - 1] };
}

export function getAt(doc: AssetDoc, path: Path): unknown {
  try { const { parent, key } = container(doc, path, false); return parent ? clone(parent[key as any]) : undefined; } catch { return undefined; }
}

export function applyOps(doc0: AssetDoc, ops: Op[]): ApplyResult {
  const doc: AssetDoc = clone(doc0); const inverse: Op[] = []; const diff: DiffEntry[] = [];
  for (const op of ops) {
    switch (op.op) {
      case 'set': {
        const before = getAt(doc, op.path);
        // the shortest missing prefix: undo removes the containers this set creates
        let created: Path | null = null;
        for (let i = op.path[0] === 'partsById' ? 3 : 2; i < op.path.length; i++) if (getAt(doc, op.path.slice(0, i)) === undefined) { created = op.path.slice(0, i); break; }
        const { parent, key } = container(doc, op.path, true);
        if (op.value === undefined) delete parent[key as any]; else parent[key as any] = clone(op.value);
        inverse.unshift(created ? { op: 'set', path: created, value: undefined } : { op: 'set', path: op.path, value: before });
        diff.push({ path: op.path.join('.'), before, after: clone(op.value) });
        break;
      }
      case 'addPart': {
        if (doc.parts.some(p => p.id === op.part.id)) throw new OpError(`Part id '${op.part.id}' exists`);
        const i = op.index ?? doc.parts.length; doc.parts.splice(i, 0, clone(op.part));
        inverse.unshift({ op: 'removePart', id: op.part.id });
        diff.push({ path: `parts.${op.part.id}`, before: undefined, after: op.part.name });
        break;
      }
      case 'removePart': {
        const i = doc.parts.findIndex(p => p.id === op.id);
        if (i < 0) throw new OpError(`No user part '${op.id}' (template parts are hidden via overrides)`);
        const [p] = doc.parts.splice(i, 1);
        inverse.unshift({ op: 'addPart', part: p, index: i });
        diff.push({ path: `parts.${op.id}`, before: p.name, after: undefined });
        break;
      }
      case 'addMaterial': {
        if (doc.materials[op.material.id]) throw new OpError(`Material '${op.material.id}' exists`);
        doc.materials[op.material.id] = clone(op.material);
        inverse.unshift({ op: 'removeMaterial', id: op.material.id });
        diff.push({ path: `materials.${op.material.id}`, before: undefined, after: op.material.name });
        break;
      }
      case 'removeMaterial': {
        const m = doc.materials[op.id]; if (!m) throw new OpError(`No material '${op.id}'`);
        delete doc.materials[op.id];
        inverse.unshift({ op: 'addMaterial', material: m });
        diff.push({ path: `materials.${op.id}`, before: m.name, after: undefined });
        break;
      }
      default: throw new OpError(`Unknown op ${(op as any).op}`);
    }
  }
  const errs = validateDoc(doc);
  if (errs.length) throw new OpError('Edit rejected: ' + errs.join('; '));
  return { doc, inverse, diff };
}

const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(isNum);

/** Structural validation, applied after every edit and when loading files. */
export function validateDoc(doc: AssetDoc): string[] {
  const e: string[] = [];
  if (!doc || typeof doc !== 'object') return ['not an object'];
  if (!ASSET_ID_RE.test(doc.assetId)) e.push('invalid assetId');
  if (!['prop', 'character', 'boss', 'environment'].includes(doc.category)) e.push('invalid category');
  if (typeof doc.name !== 'string' || doc.name.length > 200) e.push('invalid name');
  if (!Array.isArray(doc.parts) || doc.parts.length > 2000) e.push('invalid parts');
  if (!doc.materials || typeof doc.materials !== 'object') e.push('invalid materials');
  for (const [id, m] of Object.entries(doc.materials ?? {})) {
    if (m.id !== id) e.push(`material ${id}: id mismatch`);
    if (!isVec3(m.color)) e.push(`material ${id}: colour must be 3 numbers`);
    if (!isNum(m.roughness) || !isNum(m.metalness)) e.push(`material ${id}: roughness/metalness must be numbers`);
  }
  if (doc.template) {
    const t = TEMPLATES[doc.template.id];
    if (!t) e.push(`unknown template ${doc.template.id}`);
    else for (const [k, v] of Object.entries(doc.template.params)) {
      const spec = t.params.find(p => p.key === k);
      if (!spec) { e.push(`unknown template param ${k}`); continue; }
      if (!isNum(v) || (v as number) < spec.min - 1e-9 || (v as number) > spec.max + 1e-9) e.push(`${spec.label} must be ${spec.min}..${spec.max}`);
    }
  }
  const anims = (doc as any).animations;
  if (anims !== undefined) {
    if (!Array.isArray(anims) || anims.length > 64) e.push('animations must be a list of up to 64 clips');
    else for (const c of anims) {
      if (!c || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(c.id)) { e.push('animation clip id invalid'); continue; }
      if (!isNum(c.duration) || c.duration <= 0 || c.duration > 30) e.push(`clip ${c.id}: duration must be in (0, 30]`);
      if (!Array.isArray(c.keys) || c.keys.length < 1 || c.keys.length > 200) { e.push(`clip ${c.id}: keys invalid`); continue; }
      for (const k of c.keys) {
        if (!isNum(k?.t)) { e.push(`clip ${c.id}: key time must be a number`); break; }
        const p = k.pose ?? {};
        if (p.boss !== undefined && (!p.boss || BOSS_FIELDS.some(f => !isNum(p.boss[f.key]) || p.boss[f.key] < f.min || p.boss[f.key] > f.max))) {
          e.push('clip ' + c.id + ': invalid boss pose channels'); break;
        }
        if (!['lean', 'headPitch', 'egg'].every(f => isNum(p[f])) || !['root', 'footL', 'footR', 'handL', 'handR'].every(f => isVec3(p[f]))) { e.push(`clip ${c.id}: pose fields invalid`); break; }
        if (EXPRESSIVE_FIELDS.some(f => p[f.key] !== undefined && (!isNum(p[f.key]) || p[f.key] < f.min || p[f.key] > f.max))) { e.push(`clip ${c.id}: invalid expressive pose channels`); break; }
      }
    }
  }
  const checkPart = (p: Partial<PartDoc>, where: string) => {
    if (p.transform) for (const k of ['t', 'r', 's'] as const) if (p.transform[k] !== undefined && !isVec3(p.transform[k])) e.push(`${where}: transform.${k} must be 3 numbers`);
    if (p.material !== undefined && !doc.materials[p.material]) e.push(`${where}: unknown material ${p.material}`);
  };
  for (const p of doc.parts ?? []) { if (!p.id || !/^[A-Za-z0-9_\-]{1,64}$/.test(p.id)) e.push('invalid part id'); checkPart(p, `part ${p.id}`); }
  for (const [id, o] of Object.entries(doc.overrides ?? {})) checkPart(o, `override ${id}`);
  return e;
}

/** Undo/redo history of op batches. */
export interface HistoryEntry { label: string; ops: Op[]; inverse: Op[]; diff: DiffEntry[]; source: 'user' | 'ai' | 'system'; key?: string; at?: number; before?: AssetDoc; after?: AssetDoc }
export class History {
  undoStack: HistoryEntry[] = []; redoStack: HistoryEntry[] = [];
  constructor(public limit = 500) {}
  /** coalesceKey: consecutive edits with the same key within 1.5 s merge into one undo step (slider drags). */
  apply(doc: AssetDoc, ops: Op[], label: string, source: HistoryEntry['source'] = 'user', coalesceKey?: string): { doc: AssetDoc; entry: HistoryEntry } {
    const r = applyOps(doc, ops);
    const last = this.undoStack[this.undoStack.length - 1];
    if (coalesceKey && last && last.key === coalesceKey && Date.now() - (last.at ?? 0) < 1500 && !last.before) {
      last.ops = ops; last.inverse = [...r.inverse, ...last.inverse]; last.diff = r.diff; last.at = Date.now(); this.redoStack = [];
      return { doc: r.doc, entry: last };
    }
    const entry: HistoryEntry = { label, ops, inverse: r.inverse, diff: r.diff, source, key: coalesceKey, at: Date.now() };
    this.undoStack.push(entry); if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
    return { doc: r.doc, entry };
  }
  /** Whole-document replacement (restore a revision): undoable via snapshots. */
  replace(before: AssetDoc, after: AssetDoc, label: string, source: HistoryEntry['source'] = 'user') {
    this.undoStack.push({ label, ops: [], inverse: [], diff: [{ path: '(document)', before: label, after: label }], source, before: clone(before), after: clone(after), at: Date.now() });
    this.redoStack = []; return clone(after);
  }
  undo(doc: AssetDoc): AssetDoc | null {
    const e = this.undoStack.pop(); if (!e) return null;
    if (e.before) { this.redoStack.push(e); return clone(e.before); }
    const r = applyOps(doc, e.inverse); this.redoStack.push(e); return r.doc;
  }
  redo(doc: AssetDoc): AssetDoc | null {
    const e = this.redoStack.pop(); if (!e) return null;
    if (e.after) { this.undoStack.push(e); return clone(e.after); }
    const r = applyOps(doc, e.ops); this.undoStack.push(e); return r.doc;
  }
}

export const overridePath = (partId: string, ...field: Path): Path => ['overrides', partId, ...field];
