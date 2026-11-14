// Ramen Forge desktop shell (Electron main process). The renderer is
// sandboxed (contextIsolation, no node integration); every file-system or
// subprocess action goes through these validated IPC handlers.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Project } from '../node/project';
import { exportPackage, extractEngineShader, engineFingerprint, probeContract, verifyAgainstEngine, checkEngineRoot } from '../node/bridge';
import { parseObj, OBJ_MAX_BYTES } from '../node/obj';
import { buildEngineHost, EngineHost } from '../node/engineHost';
import { ProviderRegistry } from '../node/providers';
import type { AssetDoc } from '../core/doc';
import { ASSET_ID_RE } from '../core/doc';
import { fingerprint } from '../core/hash';
import { validateDoc } from '../core/ops';
import type { CompileSettings } from '../core/compile';

const APP_ROOT = path.resolve(__dirname, '..');
const userData = () => app.getPath('userData');
interface Settings { projectRoot?: string; engineRoot?: string; recent: string[] }
let settings: Settings = { recent: [] };
let project: Project | null = null;
let providers: ProviderRegistry;
let win: BrowserWindow | null = null;
let shaderCache: { fp: string; shader: any } | null = null;
let host: EngineHost | null = null;

const settingsFile = () => path.join(userData(), 'settings.json');
function loadSettings() {
  try { settings = { recent: [], ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { /* first run */ }
  if (!settings.engineRoot) { const ref = path.join(APP_ROOT, 'engine-ref'); if (fs.existsSync(ref)) settings.engineRoot = ref; }
}
const saveSettings = () => { fs.mkdirSync(userData(), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 1)); };
function need(): Project { if (!project) throw new Error('No project open'); return project; }
const dataUrlToPng = (u: string) => { const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(u); if (!m) throw new Error('bad image'); const b = Buffer.from(m[1], 'base64'); if (b.length > 16e6) throw new Error('image too large'); return b; };

function openProject(root: string, create = false) {
  if (!create) {
    const found = Project.locate(root);
    if (!found) throw new Error(`No Ramen Forge project found in or around "${root}". Pick the folder that contains forge-project.json, or use "Create project…" for a new one.`);
    root = found;
  }
  project = create ? Project.create(root, path.basename(root)) : Project.open(root);
  settings.projectRoot = root; settings.recent = [root, ...settings.recent.filter(r => r !== root)].slice(0, 8); saveSettings();
  return { root, meta: project.meta() };
}

const capture = process.argv.includes('--capture') ? { template: process.argv[process.argv.indexOf('--capture') + 1], out: path.resolve(process.argv[process.argv.indexOf('--capture') + 2] ?? 'captures') } : null;

function handlers() {
  const h = (ch: string, fn: (...a: any[]) => any) => ipcMain.handle(ch, async (_e, ...a) => {
    try { return { ok: true, value: await fn(...a) }; } catch (e: any) { return { ok: false, error: String(e?.message ?? e), detail: e?.compile?.issues }; }
  });
  h('state', () => ({ projectRoot: project?.root ?? null, engineRoot: settings.engineRoot ?? null, recent: settings.recent, engineMissing: settings.engineRoot ? checkEngineRoot(settings.engineRoot) : ['not configured'], capture: capture?.template ?? null, platform: process.platform }));
  h('project:choose', async (create: boolean) => {
    const r = await dialog.showOpenDialog(win!, { title: create ? 'Create Ramen Forge project folder' : 'Open Ramen Forge project', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return openProject(r.filePaths[0], create);
  });
  h('project:open', (root: string) => { if (!settings.recent.includes(root)) throw new Error('Not a recent project'); return openProject(root); });
  h('assets:list', () => need().listAssets());
  h('asset:load', (id: string) => ({ doc: need().readWorking(id), revisions: need().revisions(id) }));
  h('asset:exists', (id: string) => need().exists(id));
  h('asset:save', (doc: AssetDoc, label: string, source: 'user' | 'ai' | 'system') => ({ revision: need().save(doc, label, source), revisions: need().revisions(doc.assetId) }));
  h('asset:saveWorking', (doc: AssetDoc) => need().saveWorking(doc));
  h('asset:revision', (id: string, rev: number) => need().readRevision(id, rev));
  h('asset:flag', (id: string, rev: number, patch: any) => { need().setFlag(id, rev, { approved: !!patch.approved }); return need().revisions(id); });
  h('audit', (ev: Record<string, unknown>) => need().audit({ type: 'ui', ...ev }));
  h('engine:choose', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Select the Ramen Time repository root', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const missing = checkEngineRoot(r.filePaths[0]); if (missing.length) throw new Error('Not a compatible Ramen Time checkout: missing ' + missing.join(', '));
    settings.engineRoot = r.filePaths[0]; saveSettings(); shaderCache = null; return settings.engineRoot;
  });
  h('engine:shader', async () => {
    const root = settings.engineRoot; if (!root) throw new Error('Engine path not configured');
    const fp = engineFingerprint(root);
    if (shaderCache?.fp === fp) return shaderCache.shader;
    const cacheFile = path.join(userData(), `engine-contract-${fp}.json`);
    let probe: any;
    if (fs.existsSync(cacheFile)) probe = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    else { probe = await probeContract(root, path.join(userData(), 'probe')); delete probe.raw; fs.writeFileSync(cacheFile, JSON.stringify(probe)); }
    if (!probe.ok) throw new Error('Engine contract probe failed: ' + probe.mismatches.join('; '));
    const shader = { ...extractEngineShader(root, probe.values.shaderDefines), fingerprint: fp, contract: probe.values };
    shaderCache = { fp, shader }; return shader;
  });
  h('export', async (id: string, s: CompileSettings, images: Record<string, string>, verify: boolean) => {
    const p = need(); const doc = p.readWorking(id);
    const rev = p.save(doc, 'export', 'system');
    const previews: Record<string, Buffer> = {}; for (const [k, v] of Object.entries(images ?? {})) if (k !== 'thumbnail') previews[k] = dataUrlToPng(v);
    const ex = exportPackage(doc, p.exportsDir(), { settings: s, revision: `r${rev.rev}-${rev.hash.slice(0, 8)}`, thumbnailPng: images?.thumbnail ? dataUrlToPng(images.thumbnail) : undefined, previews, engineFingerprint: settings.engineRoot ? engineFingerprint(settings.engineRoot) : undefined });
    let report: any = null;
    if (verify) {
      if (!settings.engineRoot) throw new Error('Configure the Ramen Time engine path to verify exports');
      report = await verifyAgainstEngine(ex.dir, settings.engineRoot);
    }
    p.setFlag(id, rev.rev, { exported: { at: new Date().toISOString(), verified: !!report?.verified, dir: ex.dir, litHash: ex.compile.litHash } });
    p.audit({ type: 'export', assetId: id, rev: rev.rev, verified: !!report?.verified, dir: ex.dir });
    return { dir: ex.dir, manifest: JSON.parse(fs.readFileSync(path.join(ex.dir, 'manifest.json'), 'utf8')), warnings: ex.warnings, report: report && { verified: report.verified, summary: report.summary }, revisions: p.revisions(id) };
  });
  // ---- engine runtime host: frames come from the engine's own C++ (pose, transformMesh, litVertex)
  h('engine:host:start', async (id: string) => {
    if (!settings.engineRoot) throw new Error('Engine path not configured');
    const doc = need().readWorking(id);
    const t0 = Date.now();
    const b = await buildEngineHost(doc, settings.engineRoot, path.join(userData(), 'engine-hosts'));
    if (!host || host.dead || host.key !== b.key) { host?.stop(); host = new EngineHost(b.exe, b.key); }
    const info = await host.info();
    need().audit({ type: 'engine-host', assetId: id, key: b.key, reused: b.reused });
    return { ...info, key: b.key, sourceHash: fingerprint(doc), buildMs: Date.now() - t0, reused: b.reused };
  });
  // capture mode only: start the runtime for an in-memory document (no project needed)
  h('engine:host:startDoc', async (doc: AssetDoc) => {
    if (!capture) throw new Error('only in capture mode');
    const errs = validateDoc(doc); if (errs.length) throw new Error(errs.join('; '));
    if (!settings.engineRoot) throw new Error('Engine path not configured');
    const b = await buildEngineHost(doc, settings.engineRoot, path.join(userData(), 'engine-hosts'));
    host?.stop(); host = new EngineHost(b.exe, b.key);
    return { ...(await host.info()), key: b.key, sourceHash: fingerprint(doc), reused: b.reused };
  });
  h('engine:host:frame', async (reqs: { kind: 'pose' | 'static' | 'egg'; a: number[] }[]) => {
    if (!host || host.dead) throw new Error('Engine runtime is not running');
    if (!Array.isArray(reqs) || reqs.length > 16) throw new Error('bad frame request');
    const parts: Buffer[] = [];
    for (const r of reqs) {
      const a = (r.a ?? []).map(Number);
      if (r.kind === 'pose') parts.push(await host.pose(a[0], a[1], a[2], a[3], a[4]));
      else if (r.kind === 'static') parts.push(await host.staticModel(a[0], a[1], a[2]));
      else if (r.kind === 'egg') parts.push(await host.egg(a[0], a[1], a[2]));
    }
    return new Uint8Array(Buffer.concat(parts));
  });
  h('engine:host:stop', () => { host?.stop(); host = null; return true; });
  h('reveal', (dir: string) => { const root = need().exportsDir(); const rel = path.relative(root, dir); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('outside exports'); shell.showItemInFolder(dir); });
  h('import:obj', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Import OBJ mesh (geometry only)', filters: [{ name: 'Wavefront OBJ', extensions: ['obj'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const st = fs.statSync(r.filePaths[0]); if (st.size > OBJ_MAX_BYTES) throw new Error('OBJ file too large');
    const mesh = parseObj(fs.readFileSync(r.filePaths[0], 'utf8'), path.basename(r.filePaths[0], '.obj'));
    project?.audit({ type: 'import', file: path.basename(r.filePaths[0]), triangles: mesh.indices.length / 3, sha: fingerprint(mesh.positions.slice(0, 3000)) });
    return { ...mesh, source: path.basename(r.filePaths[0]) };
  });
  h('providers:list', () => providers.list());
  h('providers:update', (id: string, patch: any) => { providers.update(id, patch); project?.audit({ type: 'provider-config', id, enabled: patch.enabled, allowRemote: patch.allowRemote }); return providers.list(); });
  h('providers:revoke', (id: string) => { providers.revoke(id); project?.audit({ type: 'provider-revoke', id }); return providers.list(); });
  h('providers:complete', async (id: string, system: string, user: string, approvedRemote: boolean) => {
    if (typeof system !== 'string' || typeof user !== 'string' || user.length > 60_000) throw new Error('bad request');
    const r = await providers.complete(id, system, user, approvedRemote);
    project?.audit({ type: 'provider-call', id, tokens: r.tokens, estCost: r.estCost });
    return r;
  });
  h('capture:save', (name: string, dataUrl: string) => {
    if (!capture) throw new Error('not in capture mode'); if (!/^[a-z0-9_-]{1,64}$/i.test(name)) throw new Error('bad name');
    fs.mkdirSync(capture.out, { recursive: true }); fs.writeFileSync(path.join(capture.out, `${name}.png`), dataUrlToPng(dataUrl)); return true;
  });
  h('capture:done', () => { setTimeout(() => app.quit(), 100); return true; });
}

app.whenReady().then(() => {
  loadSettings();
  providers = new ProviderRegistry(path.join(userData(), 'providers.json'));
  handlers();
  if (settings.projectRoot && fs.existsSync(path.join(settings.projectRoot, 'forge-project.json'))) { try { openProject(settings.projectRoot); } catch { /* ignore */ } }
  win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1100, minHeight: 700, title: 'Ramen Forge', backgroundColor: '#14161c', show: !capture,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  if (capture) win.webContents.on('console-message', (e: any, level: any, message: any) => { const lv = e?.level ?? level; const msg = e?.message ?? message; if (lv === 'error' || lv === 'warning' || lv >= 2) console.log('[renderer] ' + msg); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  const devUrl = process.env.FORGE_DEV_URL;
  if (devUrl) win.loadURL(devUrl); else win.loadFile(path.join(APP_ROOT, 'dist', 'index.html'));
  if (capture) setTimeout(() => app.quit(), 90_000);
});
app.on('window-all-closed', () => { host?.stop(); app.quit(); });
void ASSET_ID_RE;
