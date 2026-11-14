// Local-first project storage. Every save appends an immutable revision; the
// working copy can always be restored from history. All paths are resolved
// inside the project root (asset ids are validated, no traversal).
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AssetDoc } from '../core/doc';
import { ASSET_ID_RE } from '../core/doc';
import { fingerprint } from '../core/hash';
import { validateDoc } from '../core/ops';
import { migrateDoc } from '../core/migrate';

export const PROJECT_FILE = 'forge-project.json';
export const MAX_ASSET_BYTES = 20 * 1024 * 1024;

export interface RevisionInfo { rev: number; hash: string; at: string; label: string; source: 'user' | 'ai' | 'system'; approved?: boolean; exported?: { at: string; verified: boolean; dir: string; litHash: string } }
export interface AssetSummary { assetId: string; name: string; category: string; tags: string[]; template?: string; revisions: number; latestHash: string; workingHash: string; approvedRev?: number; exportedRev?: number; exportedHash?: string; exportVerified?: boolean; group?: string; variantOf?: string }

export class Project {
  constructor(public root: string) {}

  static create(root: string, name: string) {
    fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
    const f = path.join(root, PROJECT_FILE);
    if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ schemaVersion: 1, name, created: new Date().toISOString(), app: 'Ramen Forge' }, null, 1));
    return new Project(root);
  }
  /** Accept the project folder, any folder inside it (assets, an asset, exports), or a parent holding exactly one project. */
  static locate(dir: string): string | null {
    let cur = path.resolve(dir);
    for (let i = 0; i < 5; i++) {
      if (fs.existsSync(path.join(cur, PROJECT_FILE))) return cur;
      const up = path.dirname(cur); if (up === cur) break; cur = up;
    }
    try {
      const kids = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(dir, e.name, PROJECT_FILE)));
      if (kids.length === 1) return path.join(dir, kids[0].name);
    } catch { /* unreadable */ }
    return null;
  }
  static open(root: string) {
    if (!fs.existsSync(path.join(root, PROJECT_FILE))) throw new Error('Not a Ramen Forge project (missing forge-project.json)');
    return new Project(root);
  }
  meta() { return JSON.parse(fs.readFileSync(path.join(this.root, PROJECT_FILE), 'utf8')); }

  private inside(...seg: string[]) {
    const p = path.resolve(this.root, ...seg);
    const rel = path.relative(path.resolve(this.root), p);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Path escapes the project');
    return p;
  }
  private assetDir(id: string) { if (!ASSET_ID_RE.test(id)) throw new Error(`Invalid asset id '${id}'`); return this.inside('assets', id); }
  private indexOf(id: string): RevisionInfo[] {
    const f = path.join(this.assetDir(id), 'revisions', 'index.json');
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  }
  private writeIndex(id: string, idx: RevisionInfo[]) { fs.writeFileSync(path.join(this.assetDir(id), 'revisions', 'index.json'), JSON.stringify(idx, null, 1)); }

  audit(event: Record<string, unknown>) {
    fs.appendFileSync(this.inside('audit.log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n');
  }

  listAssets(): AssetSummary[] {
    const dir = this.inside('assets'); if (!fs.existsSync(dir)) return [];
    const out: AssetSummary[] = [];
    for (const id of fs.readdirSync(dir).sort()) {
      if (!ASSET_ID_RE.test(id)) continue;
      try {
        const doc = this.readWorking(id); const idx = this.indexOf(id);
        const approved = [...idx].reverse().find(r => r.approved); const exported = [...idx].reverse().find(r => r.exported);
        out.push({ assetId: id, name: doc.name, category: doc.category, tags: doc.tags, template: doc.template?.id, revisions: idx.length, latestHash: idx[idx.length - 1]?.hash ?? '', workingHash: fingerprint(doc), approvedRev: approved?.rev, exportedRev: exported?.rev, exportedHash: exported?.hash, exportVerified: exported?.exported?.verified, group: (doc as any).group, variantOf: (doc as any).variantOf });
      } catch { /* skip unreadable asset */ }
    }
    return out;
  }

  private readJson(file: string): AssetDoc {
    const st = fs.statSync(file); if (st.size > MAX_ASSET_BYTES) throw new Error('Asset file too large');
    const doc = migrateDoc(JSON.parse(fs.readFileSync(file, 'utf8'))).doc;
    const errs = validateDoc(doc); if (errs.length) throw new Error('Invalid asset file: ' + errs.join('; '));
    return doc;
  }
  readWorking(id: string): AssetDoc { return this.readJson(path.join(this.assetDir(id), 'asset.json')); }
  revisions(id: string) { return this.indexOf(id); }
  readRevision(id: string, rev: number): AssetDoc {
    const r = this.indexOf(id).find(x => x.rev === rev); if (!r) throw new Error('No such revision');
    return this.readJson(path.join(this.assetDir(id), 'revisions', `${rev}.json`));
  }

  /** Save the working copy; append a revision when content changed. Never deletes history. */
  save(doc: AssetDoc, label: string, source: RevisionInfo['source']): RevisionInfo {
    const errs = validateDoc(doc); if (errs.length) throw new Error('Refusing to save invalid asset: ' + errs.join('; '));
    const dir = this.assetDir(doc.assetId);
    fs.mkdirSync(path.join(dir, 'revisions'), { recursive: true });
    const json = JSON.stringify(doc, null, 1);
    if (json.length > MAX_ASSET_BYTES) throw new Error('Asset too large to save');
    const idx = this.indexOf(doc.assetId); const hash = fingerprint(doc);
    const last = idx[idx.length - 1];
    const tmp = path.join(dir, 'asset.json.tmp'); fs.writeFileSync(tmp, json); fs.renameSync(tmp, path.join(dir, 'asset.json'));
    if (last && last.hash === hash) return last;
    const rev = (last?.rev ?? 0) + 1;
    fs.writeFileSync(path.join(dir, 'revisions', `${rev}.json`), json, { flag: 'wx' }); // immutable
    const info: RevisionInfo = { rev, hash, at: new Date().toISOString(), label: label.slice(0, 200), source };
    idx.push(info); this.writeIndex(doc.assetId, idx);
    this.audit({ type: 'save', assetId: doc.assetId, rev, hash, label, source });
    return info;
  }
  /** Autosave of the working copy only (no revision). */
  saveWorking(doc: AssetDoc) {
    const errs = validateDoc(doc); if (errs.length) throw new Error('Refusing to save invalid asset: ' + errs.join('; '));
    const dir = this.assetDir(doc.assetId); fs.mkdirSync(path.join(dir, 'revisions'), { recursive: true });
    const tmp = path.join(dir, 'asset.json.tmp'); fs.writeFileSync(tmp, JSON.stringify(doc, null, 1)); fs.renameSync(tmp, path.join(dir, 'asset.json'));
  }
  setFlag(id: string, rev: number, patch: Partial<Pick<RevisionInfo, 'approved' | 'exported'>>) {
    const idx = this.indexOf(id); const r = idx.find(x => x.rev === rev); if (!r) throw new Error('No such revision');
    Object.assign(r, patch); this.writeIndex(id, idx);
    this.audit({ type: 'flag', assetId: id, rev, ...patch });
  }
  exists(id: string) { return fs.existsSync(path.join(this.assetDir(id), 'asset.json')); }
  exportsDir() { return this.inside('exports'); }
}
