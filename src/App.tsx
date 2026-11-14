import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { compile, DEFAULT_SETTINGS, type CompileResult, type CompileSettings } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { newDoc, sanitizeId, type AssetDoc, type MaterialDoc, type PartDoc, type Transform, type TextureKind } from '../core/doc';
import { fingerprint } from '../core/hash';
import { History, overridePath, type DiffEntry, type Op } from '../core/ops';
import { interpret } from '../core/nl';
import { resolveParts, isTemplatePart } from '../core/resolve';
import { TEMPLATES } from '../core/templates';
import { SYSTEM_PROMPT, userPrompt, parseProviderOps } from '../core/aiPrompt';
import { ENGINE, TEXTURE_SLOTS } from '../core/engineContract';
import { polygon } from '../core/geom';
import { Viewport, maskIoU, type ViewMode, type ViewPreset } from './viewport';
import { defaultBossClips, isBossRig } from '../core/bossAnim';
import { defaultPlayerClips, sampleClip, supportsPoses, type Pose } from '../core/anim';
import AnimPanel, { arenaScript } from './AnimPanel';

const forge = (ch: string, ...a: unknown[]): Promise<any> => (window as any).forge.invoke(ch, ...a);
const fmt = (n: number) => n.toLocaleString();
const kib = (b: number) => `${(b / 1024).toFixed(1)} KiB`;
const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h: string): [number, number, number] => [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) / 255 * 1000) / 1000) as any;

interface ChatItem { id: number; who: 'you' | 'forge'; text: string; intents?: string[]; diff?: DiffEntry[]; ops?: Op[]; pending?: boolean; notes?: string[]; unhandled?: string[]; error?: boolean; provider?: string }
interface AssetSummary { assetId: string; name: string; category: string; tags: string[]; template?: string; revisions: number; workingHash: string; latestHash: string; approvedRev?: number; exportedRev?: number; exportedHash?: string; exportVerified?: boolean; group?: string; variantOf?: string }
interface RevisionInfo { rev: number; hash: string; at: string; label: string; source: string; approved?: boolean; exported?: { at: string; verified: boolean; dir: string; litHash: string } }

export default function App() {
  const [state, setState] = useState<any>(null);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [doc, setDocRaw] = useState<AssetDoc | null>(null);
  const [revisions, setRevisions] = useState<RevisionInfo[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('shaded');
  const [proj, setProj] = useState<'persp' | 'ortho'>('persp');
  const [gizmo, setGizmo] = useState<'translate' | 'rotate' | 'scale' | 'off'>('translate');
  const [tab, setTab] = useState<'inspect' | 'materials' | 'anim' | 'validate' | 'export' | 'history' | 'ai'>('inspect');
  const [animPose, setAnimPose] = useState<Pose | null>(null);
  const [liveFlames, setLiveFlames] = useState(true);
  const [settings, setSettings] = useState<CompileSettings>(DEFAULT_SETTINGS);
  const [chat, setChat] = useState<ChatItem[]>([{ id: 0, who: 'forge', text: 'Describe a change, e.g. "make the crest taller and the wings crimson". Edits are previewed as a diff before they are applied, and every change is undoable.' }]);
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState('rules');
  const [providers, setProviders] = useState<any[]>([]);
  const [autoApply, setAutoApply] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [filter, setFilter] = useState('');
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [engineState, setEngineState] = useState<'unknown' | 'loading' | 'ready' | 'error'>('unknown');
  const [engineErr, setEngineErr] = useState('');
  const [engineRes, setEngineRes] = useState('1280x720');
  const [engineZoom, setEngineZoom] = useState(1);
  const [light, setLight] = useState({ sun: 1.6, ambient: 0.9 });
  const [flags, setFlags] = useState({ grid: true, box: false, normals: false });
  const [compare, setCompare] = useState<{ rev: number; doc: AssetDoc } | null>(null);
  const [exportResult, setExportResult] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [roster, setRoster] = useState<null | { items: { id: string; name: string; url: string; tris: number }[]; warnings: string[] }>(null);
  const [, force] = useState(0);
  const history = useRef(new History());
  const vpEl = useRef<HTMLDivElement>(null), vp = useRef<Viewport | null>(null);
  const cmpEl = useRef<HTMLDivElement>(null), cmpVp = useRef<Viewport | null>(null);
  const chatId = useRef(1);
  const docRef = useRef<AssetDoc | null>(null); docRef.current = doc;
  const openAssetRef = useRef<(id: string) => Promise<void>>(async () => {});

  const notify = (text: string, error = false) => { setToast({ text, error }); setTimeout(() => setToast(null), error ? 7000 : 3500); };
  const refreshAssets = useCallback(async (): Promise<AssetSummary[]> => {
    try {
      const list: AssetSummary[] = await forge('assets:list');
      setAssets(list); setLibraryError(null); return list;
    } catch (e: any) {
      setLibraryError(e.message ?? 'Could not refresh the Library.'); return [];
    }
  }, []);

  // Refresh only the Library: keep the open document and undo history intact.
  useEffect(() => {
    if (!state?.projectRoot || state.capture) return;
    const refresh = () => { void refreshAssets(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [state?.projectRoot, state?.capture, refreshAssets]);

  // ---- boot
  useEffect(() => {
    (async () => {
      const s = await forge('state'); setState(s);
      setProviders(await forge('providers:list'));
      if (s.projectRoot) {
        const list = await refreshAssets();
        let last: string | null = null; try { last = localStorage.getItem('forge.lastAsset:' + s.projectRoot); } catch { /* storage unavailable */ }
        const pick = list.find(a => a.assetId === last) ?? list[0];
        if (pick && !s.capture) await openAssetRef.current(pick.assetId);
      }
      if (s.capture) { const [tid, pid] = String(s.capture).split(/[:.]/); setDocRaw(docFromTemplate(tid, pid, undefined, {}, pid)); }
    })();
  }, [refreshAssets]);

  const result: CompileResult | null = useMemo(() => (doc ? compile(doc, { ...settings, mergeByMaterial: false }, { pose: tab === 'anim' && animPose ? animPose : undefined }) : null), [doc, settings, animPose, tab]);
  const exportPreview: CompileResult | null = useMemo(() => (doc && settings.mergeByMaterial ? compile(doc, settings) : result), [doc, settings, result]);
  const parts: PartDoc[] = useMemo(() => { try { return doc ? resolveParts(doc) : []; } catch { return []; } }, [doc]);
  const transforms = useMemo(() => new Map(parts.map(p => [p.id, p.transform] as [string, Transform])), [parts]);

  // ---- viewport lifecycle
  useEffect(() => {
    if (!vpEl.current || vp.current) return;
    const v = new Viewport(vpEl.current); vp.current = v;
    v.onSelect = id => setSel(id);
    v.onTransform = (id, t) => edit([{ op: 'set', path: overridePath(id, 'transform'), value: t }], `transform ${id}`);
    v.setGizmoMode('translate');
  });
  useEffect(() => { if (vp.current && result) { const first = !vp.current.last; vp.current.setCompiled(result, transforms); if (first) vp.current.view('three-quarter'); } }, [result, transforms]);
  useEffect(() => { vp.current?.select(sel); }, [sel]);
  useEffect(() => { vp.current?.setGizmoMode(gizmo); }, [gizmo]);
  useEffect(() => { vp.current?.setProjection(proj); }, [proj]);
  useEffect(() => { const v = vp.current; if (!v) return; v.showGrid = flags.grid; v.showBox = flags.box; v.showNormals = flags.normals; v.updateHelpers(); }, [flags]);
  useEffect(() => { vp.current?.setLighting(light.sun, light.ambient); }, [light]);
  useEffect(() => {
    const v = vp.current; if (!v) return;
    const [w, h] = engineRes.split('x').map(Number);
    v.engineView = { ...v.engineView, width: w, height: h, zoom: engineZoom };
    if (mode === 'engine' && engineState !== 'ready') loadEngineShader().then(ok => { if (ok) { v.setMode('engine'); if (result) v.setCompiled(result, transforms); } });
    else { v.setMode(mode); if (mode === 'engine' && result) v.setCompiled(result, transforms); }
  }, [mode, engineRes, engineZoom]); // eslint-disable-line

  // Preview fire directly in Inspect/Materials without editing or autosaving the document.
  const flameClip = useMemo(() => doc?.template?.id === 'golden_chicken' && Number(doc.template.params.phase) === 2
    ? doc.animations?.find(c => c.id === 'black_flame_loop') : undefined, [doc]);
  useEffect(() => {
    if (!doc || !flameClip || !liveFlames || state?.capture || (tab !== 'inspect' && tab !== 'materials') || mode === 'engine') return;
    let raf = 0, lastFrame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (now - lastFrame >= 1000 / 24) {
        lastFrame = now;
        vp.current?.setCompiled(compile(doc, { ...settings, mergeByMaterial: false }, { pose: sampleClip(flameClip, (now - start) / 1000) }), transforms);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (result) vp.current?.setCompiled(result, transforms); };
  }, [doc, flameClip, liveFlames, state?.capture, tab, mode, settings, transforms, result]);

  // compare viewport
  useEffect(() => {
    if (!compare) { cmpVp.current?.dispose(); cmpVp.current = null; return; }
    if (cmpEl.current && !cmpVp.current) { cmpVp.current = new Viewport(cmpEl.current); cmpVp.current.setGizmoMode('off'); }
    const v = cmpVp.current!; const r = compile(compare.doc, { ...settings, mergeByMaterial: false });
    v.setCompiled(r, new Map()); v.setMode(mode === 'engine' ? 'shaded' : mode);
    // mirror the main camera
    const m = vp.current!; v.camera.position.copy(m.camera.position); v.controls.target.copy(m.controls.target); v.controls.update();
  }, [compare]); // eslint-disable-line

  async function loadEngineShader(): Promise<boolean> {
    setEngineState('loading');
    try { const s = await forge('engine:shader'); vp.current!.shader = s; setEngineState('ready'); return true; }
    catch (e: any) { setEngineState('error'); setEngineErr(e.message); notify('Engine shader view unavailable: ' + e.message, true); setMode('shaded'); return false; }
  }

  // ---- capture mode (headless review renders)
  useEffect(() => {
    if (!state?.capture || !doc || !result || !vp.current) return;
    (async () => {
      const v = vp.current!; await new Promise(r => setTimeout(r, 400));
      const shots: [string, () => void][] = [
        ['front', () => { v.setMode('shaded'); v.view('front'); }], ['side', () => v.view('right')], ['back', () => v.view('back')],
        ['three_quarter', () => v.view('three-quarter')], ['top', () => v.view('top')], ['oblique', () => v.view('oblique')], ['wire', () => { v.setMode('wireframe'); v.view('three-quarter'); }], ['silhouette', () => { v.setMode('silhouette'); v.view('front'); }],
      ];
      v.setGizmoMode('off');
      for (const [n, f] of shots) { f(); await new Promise(r => setTimeout(r, 150)); await forge('capture:save', n, v.snapshot()); }
      if (supportsPoses(doc)) {
        v.setMode('shaded');
        const captureClips = doc.animations?.length ? doc.animations : isBossRig(doc) ? defaultBossClips(Number(doc.template!.params.phase)) : defaultPlayerClips();
        const strips: [string, number[]][] = isBossRig(doc) ? captureClips.filter(c => c.id !== 'idle').map(c => [c.id, [0, 0.22, 0.4, 0.58, 0.78, 1].map(t => t * c.duration)]) : [['walk', [0, 0.05, 0.1, 0.15]], ['dodge', [0.04, 0.09, 0.17, 0.27]], ['throw', [0.12, 0.3, 0.4, 0.43, 0.54]]];
        for (const [id, ts] of strips) {
          const clip = captureClips.find(c => c.id === id)!;
          for (let i = 0; i < ts.length; i++) {
            v.setCompiled(compile(doc, { ...settings, mergeByMaterial: false }, { pose: sampleClip(clip, ts[i]) }), transforms);
            v.view(id === 'walk' ? 'right' : 'three-quarter'); await new Promise(r => setTimeout(r, 120));
            await forge('capture:save', `anim_${id}_${i}`, v.snapshot());
          }
        }
        v.setCompiled(result, transforms);
        // the same frames, produced by the engine runtime host and drawn with the engine shader
        try {
          const d2 = { ...doc, animations: captureClips };
          const info = await forge('engine:host:startDoc', d2);
          const ids: string[] = info.clips.map((c: any) => c.id);
          v.shader = await forge('engine:shader');
          for (const zoom of [1, 2]) {
            v.engineView = { ...v.engineView, width: 1280, height: 720, zoom }; v.setEngineLive(true); v.setMode('engine');
            if (isBossRig(doc)) {
              for (const clip of captureClips) for (const f of [0.25, 0.5, 0.75]) {
                const u8: Uint8Array = await forge('engine:host:frame', [{ kind: 'pose', a: [ids.indexOf(clip.id), clip.duration * f, 0, 0, 0] }]);
                v.setEngineFrame(new Float32Array(new Uint8Array(u8).buffer), [0, 0]);
                await new Promise(r => setTimeout(r, 120));
                await forge('capture:save', 'engine_live_z' + zoom + '_' + clip.id + '_' + Math.round(f * 100), v.snapshot());
              }
            } else for (const T of [1.0, 4.08, 4.7, 5.62, 5.75]) {
              const sc = arenaScript(T);
              const reqs: any[] = [{ kind: 'pose', a: [Math.max(0, ids.indexOf(sc.clip)), sc.ct, sc.x, sc.z, sc.rot] }]; if (sc.egg) reqs.push({ kind: 'egg', a: sc.egg });
              const u8: Uint8Array = await forge('engine:host:frame', reqs);
              v.setEngineFrame(new Float32Array(new Uint8Array(u8).buffer), zoom > 1 ? [sc.x, sc.z] : [0, 0]);
              await new Promise(r => setTimeout(r, 120));
              await forge('capture:save', 'engine_live_z' + zoom + '_' + sc.clip + '_' + Math.round(T * 100), v.snapshot());
            }
          }
          v.setEngineLive(false);
          await forge('engine:host:stop');
        } catch (e) { console.error('engine host capture failed', e); }
      }
      try {
        v.shader = await forge('engine:shader');
        for (const z of [1, 2]) { v.engineView = { ...v.engineView, width: 1280, height: 720, zoom: z }; v.setMode('engine'); v.setCompiled(result, transforms); await new Promise(r => setTimeout(r, 200)); await forge('capture:save', `engine_zoom${z}`, v.snapshot()); }
      } catch (e) { console.error(e); }
      await forge('capture:done');
    })();
  }, [state?.capture, doc, result]); // eslint-disable-line

  // ---- editing
  const setDoc = (d: AssetDoc) => { setDocRaw(d); };
  const autosave = useRef<any>(null);
  useEffect(() => {
    if (!doc || !state?.projectRoot || state?.capture) return;
    clearTimeout(autosave.current);
    autosave.current = setTimeout(() => forge('asset:saveWorking', doc).catch(e => notify(e.message, true)), 800);
  }, [doc]); // eslint-disable-line

  function edit(ops: Op[], label: string, source: 'user' | 'ai' = 'user', key?: string) {
    const d = docRef.current; if (!d || !ops.length) return false;
    try { const r = history.current.apply(d, ops, label, source, key); setDoc(r.doc); force(x => x + 1); return true; }
    catch (e: any) { notify(e.message, true); return false; }
  }
  const undo = () => { const d = docRef.current; if (!d) return; const n = history.current.undo(d); if (n) { setDoc(n); force(x => x + 1); } };
  const redo = () => { const d = docRef.current; if (!d) return; const n = history.current.redo(d); if (n) { setDoc(n); force(x => x + 1); } };
  async function saveRevision(label = 'manual save', source: 'user' | 'ai' | 'system' = 'user') {
    const d = docRef.current; if (!d || !state?.projectRoot) return;
    try { const r = await forge('asset:save', d, label, source); setRevisions(r.revisions); refreshAssets(); return r.revision; } catch (e: any) { notify(e.message, true); }
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveRevision().then(r => r && notify(`Saved revision ${r.rev}`)); }
      else if (e.key === 'w') setGizmo('translate'); else if (e.key === 'e') setGizmo('rotate'); else if (e.key === 'r') setGizmo('scale');
      else if (e.key === 'f') vp.current?.view('three-quarter'); else if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  // ---- project + library
  async function chooseProject(create: boolean) {
    try {
      clearTimeout(autosave.current);
      if (docRef.current) await forge('asset:save', docRef.current, 'before choosing project', 'system');
      const r = await forge('project:choose', create);
      if (r) {
        docRef.current = null; setDocRaw(null); history.current = new History();
        setRevisions([]); setSel(null); setCompare(null); setExportResult(null); setFilter('');
        setState(await forge('state')); await refreshAssets();
      }
    } catch (e: any) { notify(e.message, true); }
  }
  async function openAsset(id: string) {
    try { localStorage.setItem('forge.lastAsset:' + state?.projectRoot, id); } catch { /* storage unavailable */ }
    try {
      if (docRef.current) await forge('asset:saveWorking', docRef.current);
      const r = await forge('asset:load', id); history.current = new History();
      setDocRaw(r.doc); setRevisions(r.revisions); setSel(null); setCompare(null); setExportResult(null);
      if (vp.current) vp.current.last = undefined;
    } catch (e: any) { notify(e.message, true); }
  }
  openAssetRef.current = openAsset;
  async function createAsset(templateId: string, id: string, name: string, preset?: string) {
    const assetId = sanitizeId(id);
    if (await forge('asset:exists', assetId)) { notify(`Asset '${assetId}' already exists`, true); return; }
    const d = templateId === 'blank' ? newDoc(assetId, name || assetId, 'prop') : docFromTemplate(templateId, assetId, name || undefined, {}, preset);
    if (templateId === 'blank') d.parts.push(primitive('box', 'part_1'));
    await forge('asset:save', d, `created from ${templateId}`, 'user');
    await refreshAssets(); await openAsset(assetId); setShowNew(false);
  }
  async function duplicate(variant: 'copy' | 'lod') {
    const d = docRef.current; if (!d) return;
    let n = 2; const base = d.assetId.replace(/_(copy|lod)\d*$/, '');
    let id = `${base}_${variant}${n}`; while (await forge('asset:exists', id)) id = `${base}_${variant}${++n}`;
    const copy: AssetDoc = JSON.parse(JSON.stringify(d)); copy.assetId = id; copy.name = `${d.name} (${variant === 'lod' ? 'low detail' : 'copy'} ${n})`;
    copy.variantOf = d.assetId; copy.group = d.group ?? d.assetId;
    if (variant === 'lod' && copy.template && TEMPLATES[copy.template.id].params.some(p => p.key === 'detail')) { const spec = TEMPLATES[copy.template.id].params.find(p => p.key === 'detail')!; copy.template.params.detail = Math.max(spec.min, Math.round(((copy.template.params.detail as number) ?? 1) * 0.6 * 100) / 100); copy.tags = [...new Set([...copy.tags, 'lod'])]; }
    await forge('asset:save', copy, `${variant === 'lod' ? 'lower-detail variant' : 'duplicate'} of ${d.assetId}`, 'user');
    await refreshAssets(); await openAsset(id);
  }
  async function buildRoster() {
    const v = vp.current!; const items: { id: string; name: string; url: string; tris: number; mask: Uint8Array }[] = [];
    for (const a of assets.filter(a => a.category === 'character' || a.category === 'boss' || assets.length <= 12)) {
      try {
        const { doc: d } = await forge('asset:load', a.assetId); const r = compile(d);
        const mask = v.silhouetteMask(r, 48);
        const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d')!; const img = g.createImageData(48, 48);
        for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const m = mask[(47 - y) * 48 + x]; const o = (y * 48 + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = m ? 0 : 240; img.data[o + 3] = 255; }
        g.putImageData(img, 0, 0); items.push({ id: a.assetId, name: a.name, url: c.toDataURL(), tris: r.stats.triangles, mask });
      } catch { /* skip */ }
    }
    const warnings: string[] = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const s = maskIoU(items[i].mask, items[j].mask); if (s > 0.82) warnings.push(`"${items[i].name}" and "${items[j].name}" have very similar front silhouettes (${Math.round(s * 100)}% overlap). Do not rely on colour alone to tell them apart.`); }
    setRoster({ items, warnings });
  }

  // ---- AI / prompt
  async function submitPrompt() {
    const d = docRef.current; const text = prompt.trim(); if (!d || !text) return;
    setPrompt('');
    const you: ChatItem = { id: chatId.current++, who: 'you', text };
    let reply: ChatItem;
    try {
      if (provider === 'rules') {
        const r = interpret(text, d, sel ? [sel] : []);
        reply = { id: chatId.current++, who: 'forge', provider: 'Built-in interpreter', text: r.ops.length ? `Proposed ${r.ops.length} edit(s):` : 'I could not map that to an edit with the built-in interpreter.', intents: r.intents, ops: r.ops, notes: r.notes, unhandled: r.unhandled, pending: r.ops.length > 0 };
        if (r.unhandled.length) reply.notes = [...(reply.notes ?? []), 'Unhandled parts can be routed to a configured language-model provider (AI tab). The built-in interpreter only maps to template parameters, materials and part transforms; it cannot invent new geometry.'];
      } else {
        const info = providers.find(p => p.id === provider);
        let approved = false;
        if (info?.isRemote) approved = window.confirm(`Send a compact description of "${d.name}" (parameter values, part names, materials - no mesh data, no repository files) to ${info.label} at ${info.baseUrl}? Estimated cost up to $${(((userPrompt(d, [], text).length / 4 + info.limits.maxTokens) / 1000) * info.limits.costPer1kTokensUsd).toFixed(4)}.`);
        if (info?.isRemote && !approved) { setChat(c => [...c, you, { id: chatId.current++, who: 'forge', text: 'Cancelled: nothing was sent.' }]); return; }
        setBusy('Waiting for ' + (info?.label ?? provider));
        const out = await forge('providers:complete', provider, SYSTEM_PROMPT, userPrompt(d, sel ? [sel] : [], text), approved);
        const parsed = parseProviderOps(out.text);
        reply = { id: chatId.current++, who: 'forge', provider: info?.label, text: parsed.explanation || `Proposed ${parsed.ops.length} edit(s).`, ops: parsed.ops, pending: parsed.ops.length > 0, notes: [`${out.tokens} tokens${out.estCost ? `, ~$${out.estCost.toFixed(4)}` : ''}`] };
      }
      // dry-run to produce the diff (and catch invalid ops before the user approves)
      if (reply.ops?.length) {
        try { const { applyOps } = await import('../core/ops'); reply.diff = applyOps(d, reply.ops).diff; }
        catch (e: any) { reply = { ...reply, pending: false, error: true, text: 'The proposed edit was rejected by validation: ' + e.message }; }
      }
    } catch (e: any) { reply = { id: chatId.current++, who: 'forge', text: e.message, error: true }; }
    finally { setBusy(''); }
    setChat(c => [...c, you, reply]);
    if (reply.pending && autoApply) applyChat(reply);
  }
  async function applyChat(item: ChatItem) {
    if (!item.ops) return;
    if (state?.projectRoot) await saveRevision('before AI edit', 'system');
    if (edit(item.ops, `AI: ${item.intents?.join('; ') ?? item.text}`.slice(0, 160), 'ai')) {
      setChat(c => c.map(x => (x.id === item.id ? { ...x, pending: false, text: 'Applied: ' + x.text } : x)));
      setTimeout(() => saveRevision(`AI: ${(item.intents ?? []).join('; ')}`.slice(0, 160), 'ai'), 50);
    }
  }

  // ---- export
  async function doExport(verify: boolean) {
    const d = docRef.current, v = vp.current; if (!d || !v || !state?.projectRoot) { notify('Open a project asset first', true); return; }
    setBusy(verify ? 'Exporting and compiling against the engine…' : 'Exporting…');
    try {
      await forge('asset:saveWorking', d);
      const prevMode = v.mode; const images: Record<string, string> = {};
      v.setGizmoMode('off'); v.select(null);
      v.setMode('shaded'); v.view('three-quarter'); await new Promise(r => setTimeout(r, 80)); images.thumbnail = v.snapshot();
      for (const vw of ['front', 'right', 'back'] as ViewPreset[]) { v.view(vw); await new Promise(r => setTimeout(r, 50)); images[`editor_${vw}`] = v.snapshot(); }
      if (engineState === 'ready' || (await loadEngineShader())) { v.setMode('engine'); v.setCompiled(result!, transforms); await new Promise(r => setTimeout(r, 80)); images['engine_shader_fixture'] = v.snapshot(); }
      v.setMode(prevMode); v.view('three-quarter'); v.setGizmoMode(gizmo); v.select(sel);
      const r = await forge('export', d.assetId, settings, images, verify);
      setExportResult(r); setRevisions(r.revisions); refreshAssets();
      notify(r.report ? (r.report.verified ? 'Export verified against the Ramen Time engine' : 'Export written, but engine verification FAILED') : 'Export written (not verified)', r.report && !r.report.verified);
    } catch (e: any) { setExportResult({ error: e.message, detail: e.detail }); notify(e.message, true); }
    finally { setBusy(''); }
  }

  // ---- part helpers
  function primitive(kind: PartDoc['kind'], id: string): PartDoc {
    const base = { id, name: `${kind} ${id}`, kind, transform: { t: [0, 0.5, 0], r: [0, 0, 0], s: [1, 1, 1] } as Transform, material: Object.keys(docRef.current?.materials ?? { default: 1 })[0] ?? 'default' };
    const params: Record<string, any> = {
      box: { w: 1, h: 1, d: 1 }, blob: { rx: 0.5, ry: 0.5, rz: 0.5, lat: 8, lon: 12 }, cylinder: { rTop: 0.4, rBottom: 0.4, h: 1, segments: 12 },
      lathe: { profile: [[0, -0.5], [0.4, -0.45], [0.5, 0], [0.3, 0.4], [0, 0.5]], segments: 12 }, tube: { path: [[0, -0.5, 0], [0.2, 0, 0.1], [0, 0.5, 0]], radii: [0.1, 0.05], sides: 6, subdiv: 2 },
      extrude: { outline: polygon(5, 0.5, 0.5, 0.45), depth: 0.15 }, plate: { outline: polygon(6, 0.3) }, custom: { positions: [], indices: [], uvs: [] },
    };
    return { ...base, params: params[kind], smoothAngle: kind === 'box' || kind === 'extrude' ? 0 : 50 };
  }
  function addPart(kind: PartDoc['kind']) {
    const d = docRef.current; if (!d) return; let n = d.parts.length + 1; const ids = new Set(parts.map(p => p.id));
    while (ids.has(`part_${n}`)) n++;
    const p = primitive(kind, `part_${n}`); if (sel) p.parent = undefined;
    if (edit([{ op: 'addPart', part: p }], `add ${kind}`)) setSel(p.id);
  }
  async function importObj() {
    try {
      const m = await forge('import:obj'); if (!m) return;
      const d = docRef.current!; const id = sanitizeId('import_' + m.name).slice(0, 40);
      const p: PartDoc = { id: parts.some(x => x.id === id) ? id + '_' + Date.now() % 1000 : id, name: m.name, kind: 'custom', params: { positions: m.positions, indices: m.indices, uvs: m.uvs }, transform: { t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }, material: Object.keys(d.materials)[0], smoothAngle: 40 };
      if (edit([{ op: 'addPart', part: p }], `import ${m.source}`)) { setSel(p.id); edit([{ op: 'set', path: ['tags'], value: [...new Set([...d.tags, 'imported'])] }], 'tag'); }
      d.provenance.sources.push(m.source);
      notify(`Imported ${fmt(m.indices.length / 3)} triangles from ${m.source}${m.warnings.length ? ' — ' + m.warnings[0] : ''}. Record its licence in the asset notes.`);
    } catch (e: any) { notify(e.message, true); }
  }

  const selPart = parts.find(p => p.id === sel) ?? null;
  const tmpl = doc?.template ? TEMPLATES[doc.template.id] : undefined;
  const currentHash = doc ? fingerprint(doc) : '';
  const summary = assets.find(a => a.assetId === doc?.assetId);
  const reexportNeeded = !!summary?.exportedHash && summary.exportedHash !== currentHash;

  // ---------------------------------------------------------------- render
  if (!state) return <div className="boot">Starting Ramen Forge…</div>;
  return (
    <div className="app">
      <header className="top">
        <div className="brand">🍜 <b>Ramen Forge</b><span className="sub">asset studio for Ramen Time</span></div>
        <div className="crumbs">{state.projectRoot ? <span title={state.projectRoot}>Project: {state.projectRoot.split(/[\\/]/).pop()}</span> : <span className="muted">No project</span>}{doc && <> <span className="sep">›</span> <b>{doc.name}</b> <span className="pill">{doc.category}</span></>}</div>
        <div className="actions">
          <button onClick={undo} disabled={!history.current.undoStack.length} title="Undo (Ctrl+Z)">↶ Undo</button>
          <button onClick={redo} disabled={!history.current.redoStack.length} title="Redo (Ctrl+Y)">↷ Redo</button>
          <button onClick={() => saveRevision().then(r => r && notify(`Saved revision ${r.rev}`))} disabled={!doc || !state.projectRoot} title="Save revision (Ctrl+S)">Save revision</button>
          <span className={'engine-badge ' + (state.engineMissing?.length ? 'bad' : 'good')} title={state.engineRoot ?? ''} onClick={async () => { try { const r = await forge('engine:choose'); if (r) setState(await forge('state')); } catch (e: any) { notify(e.message, true); } }}>{state.engineMissing?.length ? '⚠ Engine not set' : '● Engine linked'}</span>
        </div>
      </header>

      <aside className="left">
        <section>
          <div className="row"><h3>Library <span className="pill" aria-label={`${assets.length} assets`}>{assets.length}</span></h3><span className="grow" /><button className="sm" onClick={() => refreshAssets()} disabled={!state.projectRoot} title="Find saved assets without reloading your current model">Refresh</button><button className="sm" onClick={() => setShowNew(true)} disabled={!state.projectRoot}>+ New</button></div>
          {state.projectRoot && <button className="sm" onClick={() => chooseProject(false)}>Open project…</button>}
          {libraryError && <div className="library-error" role="alert">{libraryError} Use Refresh to try again.</div>}
          {!state.projectRoot && <div className="empty">
            <p>Create or open a local project folder. Everything stays on this machine.</p>
            <button onClick={() => chooseProject(true)}>Create project…</button> <button onClick={() => chooseProject(false)}>Open project…</button>
            {state.recent?.map((r: string) => <div key={r} className="recent" onClick={async () => { await forge('project:open', r); setState(await forge('state')); refreshAssets(); }}>{r}</div>)}
          </div>}
          {state.projectRoot && <>
            <input className="search" placeholder="Search name, category, tag…" value={filter} onChange={e => setFilter(e.target.value)} />
            <div className="assets" role="region" aria-label="Project assets">
              {assets.filter(a => !filter || (a.name + ' ' + a.assetId + ' ' + a.category + ' ' + a.tags.join(' ') + ' ' + (a.group ?? '')).toLowerCase().includes(filter.toLowerCase())).map(a => (
                <div key={a.assetId} className={'asset ' + (doc?.assetId === a.assetId ? 'active' : '')} role="button" tabIndex={0} aria-pressed={doc?.assetId === a.assetId} onClick={() => openAsset(a.assetId)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAsset(a.assetId); } }}>
                  <div className="asset-name">{a.variantOf ? '↳ ' : ''}{a.name}</div>
                  <div className="asset-meta"><span className="pill">{a.category}</span> r{a.revisions}
                    {a.approvedRev && <span className="pill good" title="Approved revision">✔ r{a.approvedRev}</span>}
                    {a.exportedRev && <span className={'pill ' + (a.exportVerified ? 'good' : 'warn')} title="Last exported revision (in game when integrated)">{a.exportVerified ? '⬢' : '⬡'} r{a.exportedRev}</span>}
                    {a.exportedHash && a.exportedHash !== a.workingHash && <span className="pill warn" title="Changed since last export">re-export</span>}
                  </div>
                </div>))}
              {!assets.length && !libraryError && <div className="muted pad">No assets yet. Click “+ New”.</div>}
            </div>
            <div className="row wrap">
              <button className="sm" disabled={!doc} onClick={() => duplicate('copy')}>Duplicate</button>
              <button className="sm" disabled={!doc?.template} onClick={() => duplicate('lod')} title="Create a lower-detail variant">LOD variant</button>
              <button className="sm" disabled={!assets.length} onClick={buildRoster}>Silhouette roster</button>
            </div>
          </>}
        </section>
        {doc && <section className="grow-sec">
          <div className="row"><h3>Hierarchy</h3><span className="grow" />
            <select className="sm" value="" onChange={e => { if (e.target.value === 'obj') importObj(); else if (e.target.value) addPart(e.target.value as any); }}>
              <option value="">+ Add part</option>{['box', 'blob', 'cylinder', 'lathe', 'tube', 'extrude', 'plate'].map(k => <option key={k} value={k}>{k}</option>)}<option value="obj">Import OBJ…</option>
            </select></div>
          <div className="tree">
            {parts.map(p => (
              <div key={p.id} className={'node ' + (sel === p.id ? 'active' : '') + (p.hidden ? ' hidden' : '')} onClick={() => setSel(p.id)} style={{ paddingLeft: p.parent ? 22 : 8 }}>
                <span className="swatch" style={{ background: hex(doc.materials[p.material]?.color ?? [1, 0, 1]) }} />
                <span className="grow">{p.name}{p.mirror ? ' ⇋' : ''}</span>
                {p.placeholder && <span className="pill warn" title="Placeholder geometry">blockout</span>}
                <span className="kind">{p.kind}</span>
                <button className="eye" title={p.hidden ? 'Show' : 'Hide'} onClick={e => { e.stopPropagation(); edit([{ op: 'set', path: overridePath(p.id, 'hidden'), value: p.hidden ? undefined : true }], `${p.hidden ? 'show' : 'hide'} ${p.name}`); }}>{p.hidden ? '◌' : '●'}</button>
              </div>))}
          </div>
        </section>}
      </aside>

      <main className="center">
        <div className="toolbar">
          {(['shaded', 'wireframe', 'normals', 'uv', 'silhouette', 'engine'] as ViewMode[]).map(m => <button key={m} className={'tb ' + (mode === m ? 'on' : '')} onClick={() => setMode(m)} title={m === 'engine' ? "Renders with the engine's GLSL (gfx.h) and oblique camera. Approximation fixture: not a device capture." : ''}>{m === 'engine' ? 'Engine shader' : m[0].toUpperCase() + m.slice(1)}</button>)}
          {flameClip && (tab === 'inspect' || tab === 'materials') && mode !== 'engine' && <label className="chk"><input type="checkbox" checked={liveFlames} onChange={e => setLiveFlames(e.target.checked)} />Live black flames</label>}
          <span className="div" />
          {mode !== 'engine' && <>
            <button className={'tb ' + (proj === 'persp' ? 'on' : '')} onClick={() => setProj('persp')}>Persp</button><button className={'tb ' + (proj === 'ortho' ? 'on' : '')} onClick={() => setProj('ortho')}>Ortho</button>
            <span className="div" />
            {(['front', 'back', 'left', 'right', 'top', 'oblique'] as ViewPreset[]).map(v => <button key={v} className="tb" onClick={() => vp.current?.view(v)} title={v === 'oblique' ? 'Ramen Time camera direction (tilt 0.8 / 0.55)' : ''}>{v === 'oblique' ? 'Game angle' : v[0].toUpperCase() + v.slice(1)}</button>)}
            <span className="div" />
            {(['translate', 'rotate', 'scale', 'off'] as const).map(g => <button key={g} className={'tb ' + (gizmo === g ? 'on' : '')} onClick={() => setGizmo(g)} title="W / E / R">{g === 'off' ? 'No gizmo' : g[0].toUpperCase() + g.slice(1)}</button>)}
            <span className="div" />
            <label className="chk"><input type="checkbox" checked={flags.grid} onChange={e => setFlags({ ...flags, grid: e.target.checked })} />Grid</label>
            <label className="chk"><input type="checkbox" checked={flags.box} onChange={e => setFlags({ ...flags, box: e.target.checked })} />Bounds</label>
            <label className="chk"><input type="checkbox" checked={flags.normals} onChange={e => setFlags({ ...flags, normals: e.target.checked })} />Normals</label>
            <details className="pop"><summary className="tb">Lighting</summary><div className="popbody">
              <label>Sun {light.sun.toFixed(1)}<input type="range" min={0} max={4} step={0.1} value={light.sun} onChange={e => setLight({ ...light, sun: +e.target.value })} /></label>
              <label>Ambient {light.ambient.toFixed(1)}<input type="range" min={0} max={3} step={0.1} value={light.ambient} onChange={e => setLight({ ...light, ambient: +e.target.value })} /></label>
              <small>Sun direction follows the engine (kShadowSunDir).</small></div></details>
          </>}
          {mode === 'engine' && <>
            <select value={engineRes} onChange={e => setEngineRes(e.target.value)} title="Representative output resolution">{['854x480', '1280x720', '1920x1080', '2400x1080', '2992x1344'].map(r => <option key={r}>{r}</option>)}</select>
            <select value={engineZoom} onChange={e => setEngineZoom(+e.target.value)}><option value={1}>Gameplay scale (zoom 1.0)</option><option value={2}>Closest cinematic (zoom 2.0)</option><option value={0.5}>Party spread (zoom 0.5)</option></select>
            <span className="muted">{engineState === 'loading' ? 'compiling engine probe…' : 'Engine GLSL fixture: approximate, not a device capture'}</span>
          </>}
          <span className="grow" />
          {compare ? <button className="tb on" onClick={() => setCompare(null)}>Close compare</button> : null}
        </div>
        <div className="views">
          <div className="vp-wrap"><div ref={vpEl} className="vp" />{mode === 'engine' && <div className="vp-label">ENGINE SHADER FIXTURE · gfx.h GLSL · {engineRes} · zoom {engineZoom}</div>}{mode !== 'engine' && <div className="vp-label">EDITOR PREVIEW · compiled engine triangles</div>}
            {!doc && <div className="vp-empty">{state.projectRoot ? 'Select or create an asset' : 'Create or open a project to start'}</div>}</div>
          {compare && <div className="vp-wrap"><div ref={cmpEl} className="vp" /><div className="vp-label">REVISION r{compare.rev}</div></div>}
        </div>
        <div className="chat">
          <div className="log">
            {chat.map(c => (
              <div key={c.id} className={'msg ' + c.who + (c.error ? ' error' : '')}>
                <b>{c.who === 'you' ? 'You' : c.provider ?? 'Forge'}</b> {c.text}
                {c.intents?.length ? <ul>{c.intents.map((t, i) => <li key={i}>{t}</li>)}</ul> : null}
                {c.diff?.length ? <details open={c.pending}><summary>Diff ({c.diff.length})</summary><table className="diff"><tbody>{c.diff.map((d, i) => <tr key={i}><td>{d.path}</td><td className="b">{short(d.before)}</td><td>→</td><td className="a">{short(d.after)}</td></tr>)}</tbody></table></details> : null}
                {c.unhandled?.length ? <div className="warn-t">Not handled: {c.unhandled.map(u => `“${u}”`).join(', ')}</div> : null}
                {c.notes?.map((n, i) => <div key={i} className="note">{n}</div>)}
                {c.pending && <div className="row"><button className="sm primary" onClick={() => applyChat(c)}>Apply</button><button className="sm" onClick={() => setChat(x => x.map(y => (y.id === c.id ? { ...y, pending: false, text: 'Discarded: ' + y.text } : y)))}>Discard</button></div>}
              </div>))}
          </div>
          <div className="prompt">
            <select value={provider} onChange={e => setProvider(e.target.value)}>{providers.filter(p => p.enabled).map(p => <option key={p.id} value={p.id}>{p.id === 'rules' ? 'Built-in' : p.label}</option>)}</select>
            <input placeholder={doc ? (sel ? `Describe a change (selected: ${selPart?.name})…` : 'Describe a change…') : 'Open an asset first'} disabled={!doc || !!busy} value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitPrompt()} />
            <label className="chk"><input type="checkbox" checked={autoApply} onChange={e => setAutoApply(e.target.checked)} />auto-apply</label>
            <button className="primary" disabled={!doc || !prompt.trim() || !!busy} onClick={submitPrompt}>Send</button>
          </div>
        </div>
      </main>

      <aside className="right">
        <nav className="tabs">{(['inspect', 'materials', 'anim', 'validate', 'export', 'history', 'ai'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{({ inspect: 'Inspect', materials: 'Materials', anim: 'Animate', validate: 'Validate', export: 'Export', history: 'History', ai: 'AI' })[t]}{t === 'validate' && result && result.issues.some(i => i.severity !== 'info') ? <span className={'dot ' + (result.ok ? 'warn' : 'bad')} /> : null}</button>)}</nav>
        <div className="panel">
          {!doc && <div className="muted pad">No asset open.</div>}
          {doc && tab === 'inspect' && <>
            {tmpl && <section><h3>{tmpl.name} <span className="muted">template v{tmpl.version}</span></h3><p className="muted small">{tmpl.description}</p>
              {tmpl.presets?.length ? <label className="field">Template preset (applies to this asset, undoable)<select value="" onChange={e => { const pr = tmpl.presets!.find(x => x.id === e.target.value); if (!pr) return;
                const mats = pr.materials(); const ops: Op[] = Object.entries(pr.params).map(([k, v]) => ({ op: 'set' as const, path: ['template', 'params', k], value: v }));
                for (const [id, m] of Object.entries(mats)) ops.push(doc.materials[id] ? { op: 'set', path: ['materials', id, 'color'], value: m.color } : { op: 'addMaterial', material: m });
                edit(ops, `apply preset ${pr.name}`); }}><option value="">Choose a preset…</option>{tmpl.presets.map(pr => <option key={pr.id} value={pr.id}>{pr.name} — {pr.description}</option>)}</select></label> : null}
              {[...new Set(tmpl.params.map(p => p.group ?? ''))].map(g => <div key={g} className="group"><h4>{g}</h4>
                {tmpl.params.filter(p => (p.group ?? '') === g).map(p => { const v = Number(doc.template!.params[p.key] ?? tmpl.defaults[p.key]); return p.options ? (
                  <label key={p.key} className="field">{p.label}<select value={Math.round(v)} onChange={e => edit([{ op: 'set', path: ['template', 'params', p.key], value: +e.target.value }], `${p.label}: ${p.options![+e.target.value]}`)}>{p.options.map((o, i) => <option key={o} value={i}>{o}</option>)}</select></label>) : (
                  <label key={p.key} className="slider"><span>{p.label}</span><input type="range" min={p.min} max={p.max} step={p.step ?? 0.01} value={v} onChange={e => edit([{ op: 'set', path: ['template', 'params', p.key], value: +e.target.value }], `${p.label}`, 'user', `param:${p.key}`)} /><span className="val">{v.toFixed(p.step === 1 ? 0 : 2)}</span></label>); })}</div>)}
            </section>}
            {selPart ? <PartInspector part={selPart} doc={doc} template={isTemplatePart(doc, selPart.id)} edit={edit} onDelete={() => { if (isTemplatePart(doc, selPart.id)) edit([{ op: 'set', path: overridePath(selPart.id, 'hidden'), value: true }], `hide ${selPart.name}`); else { edit([{ op: 'removePart', id: selPart.id }], `delete ${selPart.name}`); setSel(null); } }} />
              : <section><p className="muted">Click a part in the viewport or hierarchy to edit it. Template parts keep their template wiring: your edits are stored as overrides and survive template parameter changes.</p></section>}
            <section><h3>Asset</h3>
              <label className="field">Name<input value={doc.name} onChange={e => edit([{ op: 'set', path: ['name'], value: e.target.value }], 'rename', 'user', 'name')} /></label>
              <label className="field">Category<select value={doc.category} onChange={e => edit([{ op: 'set', path: ['category'], value: e.target.value }], 'category')}>{['prop', 'character', 'boss', 'environment'].map(c => <option key={c}>{c}</option>)}</select></label>
              <label className="field">Tags<input value={doc.tags.join(', ')} onChange={e => edit([{ op: 'set', path: ['tags'], value: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }], 'tags', 'user', 'tags')} /></label>
              <label className="field">Group<input value={doc.group ?? ''} onChange={e => edit([{ op: 'set', path: ['group'], value: e.target.value || undefined }], 'group', 'user', 'group')} /></label>
              <label className="field">Notes / licence<textarea value={doc.notes ?? ''} onChange={e => edit([{ op: 'set', path: ['notes'], value: e.target.value }], 'notes', 'user', 'notes')} /></label>
              <div className="muted small">Provenance: {doc.provenance.backend} · {doc.provenance.license}{doc.provenance.sources.length ? ' · sources: ' + doc.provenance.sources.join(', ') : ''}</div>
            </section>
          </>}
          {doc && tab === 'anim' && <AnimPanel doc={doc} edit={edit} setPose={setAnimPose} poseVertices={result?.stats.engineVertices ?? 0} engine={{
            start: async () => { await forge('asset:saveWorking', doc); return forge('engine:host:start', doc.assetId); },
            stop: async () => { await forge('engine:host:stop'); },
            frame: async reqs => { const u8: Uint8Array = await forge('engine:host:frame', reqs); const copy = new Uint8Array(u8); return new Float32Array(copy.buffer); },
            show: async (on, zoom) => {
              const v = vp.current; if (!v) return false;
              if (!on) { v.setEngineLive(false); v.engineView = { ...v.engineView, panX: 0, panZ: 0 }; setMode('shaded'); v.setGizmoMode(gizmo); return true; }
              if (engineState !== 'ready' && !(await loadEngineShader())) return false;
              setEngineZoom(zoom); v.engineView = { ...v.engineView, zoom }; v.setGizmoMode('off'); v.setEngineLive(true); setMode('engine'); v.setMode('engine'); return true;
            },
            draw: (lit, pan) => vp.current?.setEngineFrame(lit, pan),
          }} />}
          {doc && tab === 'materials' && <MaterialsPanel doc={doc} parts={parts} edit={edit} sel={selPart} />}
          {doc && tab === 'validate' && result && <ValidatePanel r={result} merged={exportPreview!} settings={settings} setSettings={setSettings} fullTris={compile(doc, DEFAULT_SETTINGS).stats.triangles} />}
          {doc && tab === 'export' && <section>
            <h3>Export to Ramen Time</h3>
            <p className="small">Mode A writes compact generated C++ (<code>ramen::forge::build…()</code> → <code>ramen::Model</code>) through the existing <code>gameplay/mesh.h</code> interfaces. Verification compiles it against the configured engine with the engine's own flags, runs <code>validMesh()</code>, checks bounds and limits, and compares the packed LitVertex hash with the Forge compiler.</p>
            <label className="field">LOD factor {settings.lodFactor.toFixed(2)}<input type="range" min={0.3} max={1} step={0.05} value={settings.lodFactor} onChange={e => setSettings({ ...settings, lodFactor: +e.target.value })} /></label>
            <label className="chk"><input type="checkbox" checked={settings.mergeByMaterial} onChange={e => setSettings({ ...settings, mergeByMaterial: e.target.checked })} />Merge parts sharing a material ({exportPreview?.stats.parts} parts)</label>
            <div className="kv"><span>Engine vertices</span><b>{fmt(exportPreview!.stats.engineVertices)}</b><span>Triangles</span><b>{fmt(exportPreview!.stats.triangles)}</b><span>Status</span><b className={exportPreview!.ok ? 'good-t' : 'bad-t'}>{exportPreview!.ok ? 'no errors' : 'has errors'}</b></div>
            {reexportNeeded && <div className="warn-box">The asset changed since the last export (r{summary?.exportedRev}); re-export to update the game.</div>}
            <div className="row"><button className="primary" disabled={!exportPreview!.ok || !!busy || !state.projectRoot} onClick={() => doExport(true)}>Export + verify against engine</button><button disabled={!exportPreview!.ok || !!busy || !state.projectRoot} onClick={() => doExport(false)}>Export only</button></div>
            <div className="muted small">Mode B (binary .ramenasset mesh) is gated: no engine importer exists, so it is not offered as a runtime export.</div>
            {exportResult?.error && <div className="bad-box">{exportResult.error}{exportResult.detail && <ul>{exportResult.detail.filter((i: any) => i.severity === 'error').map((i: any, k: number) => <li key={k}>{i.message}</li>)}</ul>}</div>}
            {exportResult?.dir && <div className="result">
              <div className={exportResult.report?.verified ? 'good-box' : 'warn-box'}>{exportResult.report ? (exportResult.report.verified ? '✔ Verified against the engine' : '✖ Engine verification failed') : 'Exported without verification'}</div>
              {exportResult.report?.summary.map((s: string, i: number) => <div key={i} className="small">• {s}</div>)}
              <div className="small muted">Device render capture: not performed (requires a device or emulator). The engine-shader preview image in the package is labelled as a fixture.</div>
              <div className="kv"><span>Package</span><code className="wrapc">{exportResult.dir}</code><span>Function</span><code>{exportResult.manifest.cpp.function}</code><span>Header</span><code>{exportResult.manifest.cpp.header} ({kib(exportResult.manifest.cpp.bytes)})</code><span>Revision</span><code>{exportResult.manifest.revision}</code><span>Mesh</span><code>{exportResult.manifest.compatibility.mesh}</code><span>Material</span><code>{exportResult.manifest.compatibility.material}</code><span>Animation</span><code>{exportResult.manifest.compatibility.animation}</code></div>
              {exportResult.warnings?.map((w: string, i: number) => <div key={i} className="warn-box">{w}</div>)}
              {exportResult.manifest.animations?.[0] && <div className="kv"><span>Animation</span><code>{exportResult.manifest.animations[0].function}</code><span>Clips</span><b>{exportResult.manifest.animations[0].clips.map((c: any) => c.id).join(', ')}</b><span>Keyframes</span><b>{exportResult.manifest.animations[0].keyframes} ({kib(exportResult.manifest.animations[0].bytes)} source)</b><span>Per-frame upload</span><b>{kib(exportResult.manifest.animations[0].perFrameUploadBytes)} per animated asset (dynamic path)</b></div>}
              <button className="sm" onClick={() => forge('reveal', exportResult.dir)}>Show in folder</button>
              <h4>Integrate</h4>
              <pre className="code">{`#include "${exportResult.manifest.cpp.header.replace('engine/', '')}"\n// static prop: merge into an area model\nauto m = ramen::transformModel(ramen::forge::${exportResult.manifest.cpp.function.split('::').pop()}(), x, 0, z, rotY);\n// boss / dynamic: gpu.model(m) each frame`}</pre>
              <div className="muted small">Ramen Forge never edits the Ramen Time repository. Copy the header into the game yourself when you approve the change.</div>
            </div>}
          </section>}
          {doc && tab === 'history' && <section>
            <h3>Revisions</h3>
            <p className="muted small">Every save is an immutable revision. AI edits save a revision before and after, so earlier versions are always recoverable.</p>
            <div className="revs">{[...revisions].reverse().map(r => (
              <div key={r.rev} className={'rev ' + (r.hash === currentHash ? 'current' : '')}>
                <div><b>r{r.rev}</b> <span className={'pill ' + (r.source === 'ai' ? 'ai' : '')}>{r.source}</span>{r.approved && <span className="pill good">approved</span>}{r.exported && <span className={'pill ' + (r.exported.verified ? 'good' : 'warn')}>{r.exported.verified ? 'exported ✔' : 'exported'}</span>}</div>
                <div className="small">{r.label}</div><div className="muted small">{new Date(r.at).toLocaleString()} · {r.hash.slice(0, 10)}</div>
                <div className="row">
                  <button className="sm" onClick={async () => { const d = await forge('asset:revision', doc.assetId, r.rev); setDoc(history.current.replace(doc, d, `restore r${r.rev}`)); notify(`Restored r${r.rev} into the working copy (undoable). Save to record it.`); }}>Restore</button>
                  <button className="sm" onClick={async () => setCompare({ rev: r.rev, doc: await forge('asset:revision', doc.assetId, r.rev) })}>Compare</button>
                  <button className="sm" onClick={async () => setRevisions(await forge('asset:flag', doc.assetId, r.rev, { approved: !r.approved }))}>{r.approved ? 'Unapprove' : 'Approve'}</button>
                </div>
              </div>))}</div>
            <h3>Undo stack</h3>
            <div className="revs">{[...history.current.undoStack].reverse().slice(0, 40).map((h, i) => <div key={i} className="small hist">{h.source === 'ai' ? '🤖 ' : ''}{h.label} <span className="muted">({h.diff.length} change{h.diff.length === 1 ? '' : 's'})</span></div>)}</div>
          </section>}
          {tab === 'ai' && <ProvidersPanel providers={providers} setProviders={setProviders} />}
        </div>
      </aside>

      {showNew && <NewAssetDialog onClose={() => setShowNew(false)} onCreate={createAsset} />}
      {roster && <div className="modal" onClick={() => setRoster(null)}><div className="dialog wide" onClick={e => e.stopPropagation()}>
        <h3>Silhouette roster (front, normalized)</h3>
        <div className="roster">{roster.items.map(i => <figure key={i.id}><img src={i.url} width={96} height={96} /><figcaption>{i.name}<br /><span className="muted">{fmt(i.tris)} tris</span></figcaption></figure>)}</div>
        {roster.warnings.length ? roster.warnings.map((w, i) => <div key={i} className="warn-box">{w}</div>) : <div className="good-box">No two silhouettes overlap above 82%.</div>}
        <button onClick={() => setRoster(null)}>Close</button></div></div>}
      {busy && <div className="busy">{busy}</div>}
      {toast && <div className={'toast ' + (toast.error ? 'error' : '')}>{toast.text}</div>}
    </div>
  );
}

function short(v: unknown) { if (v === undefined) return '—'; const s = JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + '…' : s; }

function NumRow({ label, value, onChange, step = 0.01 }: { label: string; value: number[]; onChange: (v: number[]) => void; step?: number }) {
  return <div className="numrow"><span>{label}</span>{value.map((v, i) => <input key={i} type="number" step={step} value={Math.round(v * 10000) / 10000} onChange={e => { const n = [...value]; n[i] = Number(e.target.value); if (Number.isFinite(n[i])) onChange(n); }} />)}</div>;
}

function PartInspector({ part, doc, template, edit, onDelete }: { part: PartDoc; doc: AssetDoc; template: boolean; edit: (ops: Op[], label: string, source?: 'user' | 'ai', key?: string) => boolean; onDelete: () => void }) {
  const set = (field: (string | number)[], value: unknown, label: string, key?: string) => edit([{ op: 'set', path: overridePath(part.id, ...field), value }], `${part.name}: ${label}`, 'user', key);
  const [json, setJson] = useState<Record<string, string>>({});
  useEffect(() => setJson({}), [part.id]);
  const scalars = Object.entries(part.params).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean');
  const arrays = Object.entries(part.params).filter(([, v]) => Array.isArray(v));
  return <section>
    <div className="row"><h3>{part.name}</h3><span className="grow" /><span className="pill">{part.kind}</span>{template && <span className="pill" title="Generated by the template; edits are overrides">template</span>}</div>
    <label className="field">Name<input value={part.name} onChange={e => set(['name'], e.target.value, 'rename', `name:${part.id}`)} /></label>
    <label className="field">Material<select value={part.material} onChange={e => set(['material'], e.target.value, 'material')}>{Object.values(doc.materials).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    <label className="field">Role<input value={part.role ?? ''} onChange={e => set(['role'], e.target.value || undefined, 'role', `role:${part.id}`)} /></label>
    <NumRow label="Position" value={part.transform.t} onChange={v => set(['transform', 't'], v, 'move', `t:${part.id}`)} />
    <NumRow label="Rotation°" value={part.transform.r} step={1} onChange={v => set(['transform', 'r'], v, 'rotate', `r:${part.id}`)} />
    <NumRow label="Scale" value={part.transform.s} onChange={v => set(['transform', 's'], v, 'scale', `s:${part.id}`)} />
    <label className="slider"><span>Smoothing angle</span><input type="range" min={0} max={90} step={1} value={part.smoothAngle ?? 40} onChange={e => set(['smoothAngle'], +e.target.value, 'smoothing', `sa:${part.id}`)} /><span className="val">{part.smoothAngle ?? 40}°</span></label>
    <div className="row"><label className="chk"><input type="checkbox" checked={!!part.mirror} onChange={e => set(['mirror'], e.target.checked || undefined, 'mirror')} />Mirror across X</label>
      <label className="chk"><input type="checkbox" checked={!!part.placeholder} onChange={e => set(['placeholder'], e.target.checked || undefined, 'placeholder flag')} />Placeholder</label></div>
    <h4>Generator</h4>
    {scalars.map(([k, v]) => <label key={k} className="field">{k}{typeof v === 'boolean' ? <input type="checkbox" checked={v} onChange={e => set(['params', k], e.target.checked, k)} /> : <input type="number" step={0.01} value={v as number} onChange={e => Number.isFinite(+e.target.value) && set(['params', k], +e.target.value, k, `p:${part.id}:${k}`)} />}</label>)}
    {arrays.filter(([k]) => part.kind !== 'custom' || k === 'none').map(([k, v]) => <label key={k} className="field">{k} <span className="muted small">(JSON)</span>
      <textarea className="mono" value={json[k] ?? JSON.stringify(v)} onChange={e => { setJson({ ...json, [k]: e.target.value }); try { const p = JSON.parse(e.target.value); if (Array.isArray(p)) set(['params', k], p, k, `p:${part.id}:${k}`); } catch { /* keep typing */ } }} /></label>)}
    {part.kind === 'custom' && <div className="muted small">Imported mesh: {(part.params.indices?.length ?? 0) / 3} triangles.</div>}
    <div className="row"><button className="sm danger" onClick={onDelete}>{template ? 'Hide part' : 'Delete part'}</button></div>
  </section>;
}

function MaterialsPanel({ doc, parts, edit, sel }: { doc: AssetDoc; parts: PartDoc[]; edit: any; sel: PartDoc | null }) {
  const setM = (id: string, k: keyof MaterialDoc, v: unknown, key?: string) => edit([{ op: 'set', path: ['materials', id, k], value: v }], `${doc.materials[id].name}: ${String(k)}`, 'user', key);
  const add = () => { let n = 1; while (doc.materials[`mat_${n}`]) n++; const m: MaterialDoc = { id: `mat_${n}`, name: `Material ${n}`, color: [0.8, 0.8, 0.8], roughness: 0.85, metalness: 0, texture: 'flat' }; const ops: Op[] = [{ op: 'addMaterial', material: m }]; if (sel) ops.push({ op: 'set', path: overridePath(sel.id, 'material'), value: m.id }); edit(ops, 'add material'); };
  const palette = [...new Set(Object.values(doc.materials).map(m => hex(m.color)))];
  return <section>
    <div className="row"><h3>Materials</h3><span className="grow" /><button className="sm" onClick={add}>+ Material{sel ? ' for selection' : ''}</button></div>
    <div className="palette">{palette.map(c => <span key={c} className="swatch big" style={{ background: c }} title={c} />)}</div>
    {Object.values(doc.materials).map(m => {
      const users = parts.filter(p => p.material === m.id);
      return <div key={m.id} className={'mat ' + (sel?.material === m.id ? 'active' : '')}>
        <div className="row"><input type="color" value={hex(m.color)} onChange={e => setM(m.id, 'color', unhex(e.target.value), `c:${m.id}`)} /><input className="grow" value={m.name} onChange={e => setM(m.id, 'name', e.target.value, `n:${m.id}`)} /></div>
        <label className="slider"><span>Roughness</span><input type="range" min={0} max={1} step={0.01} value={m.roughness} onChange={e => setM(m.id, 'roughness', +e.target.value, `r:${m.id}`)} /><span className="val">{m.roughness.toFixed(2)}</span></label>
        <label className="slider"><span>Metalness</span><input type="range" min={0} max={1} step={0.01} value={m.metalness} onChange={e => setM(m.id, 'metalness', +e.target.value, `m:${m.id}`)} /><span className="val">{m.metalness.toFixed(2)}</span></label>
        <label className="field">Surface<select value={m.texture} onChange={e => setM(m.id, 'texture', e.target.value as TextureKind)}>{Object.keys(TEXTURE_SLOTS).map(t => <option key={t} value={t}>{t === 'flat' ? 'flat colour' : `${t} (atlas tile ${TEXTURE_SLOTS[t as TextureKind]})`}</option>)}</select></label>
        <label className="slider"><span>Emissive <span className="pill warn" title="The engine shader has no emissive term">unsupported</span></span><input type="range" min={0} max={1} step={0.05} value={m.emissive ?? 0} onChange={e => setM(m.id, 'emissive', +e.target.value || undefined, `e:${m.id}`)} /><span className="val">{(m.emissive ?? 0).toFixed(2)}</span></label>
        <label className="slider"><span>Opacity <span className="pill warn" title="Models render opaque in the engine">unsupported</span></span><input type="range" min={0} max={1} step={0.05} value={m.opacity ?? 1} onChange={e => setM(m.id, 'opacity', +e.target.value < 1 ? +e.target.value : undefined, `o:${m.id}`)} /><span className="val">{(m.opacity ?? 1).toFixed(2)}</span></label>
        <div className="muted small">Used by: {users.map(u => u.name).join(', ') || 'nothing'}{sel && sel.material !== m.id && <> · <a onClick={() => edit([{ op: 'set', path: overridePath(sel.id, 'material'), value: m.id }], `assign ${m.name}`)}>assign to {sel.name}</a></>}</div>
      </div>;
    })}
  </section>;
}

function ValidatePanel({ r, merged, settings, setSettings, fullTris }: { fullTris: number; r: CompileResult; merged: CompileResult; settings: CompileSettings; setSettings: (s: CompileSettings) => void }) {
  const s = merged.stats; const b = s.budget;
  const pct = Math.min(100, (s.engineVertices / b.targetVertices) * 100);
  return <section>
    <h3>Engine compatibility</h3>
    <div className={merged.ok ? 'good-box' : 'bad-box'}>{merged.ok ? 'Passes the Forge compiler checks. Final compatibility is only declared after the export compiles against the engine.' : 'Has errors: export is blocked.'}</div>
    <div className="kv">
      <span>Source vertices</span><b>{fmt(s.sourceVertices)}</b>
      <span>Engine vertices</span><b>{fmt(s.engineVertices)} <span className="muted">(triangle list)</span></b>
      <span>Triangles</span><b>{fmt(s.triangles)}</b>
      <span>Material parts</span><b>{s.parts}</b>
      <span>CPU mesh (36 B/vtx)</span><b>{kib(s.meshBytes)}</b>
      <span>GPU LitVertex (60 B/vtx)</span><b>{kib(s.gpuBytes)}</b>
      <span>Per-frame upload</span><b>{s.perFrameUploadBytes ? kib(s.perFrameUploadBytes) + ' (dynamic path)' : '0 (cached)'}</b>
      <span>Scratch flushes</span><b>{s.scratchFlushes} × {fmt(ENGINE.scratchVertices)}</b>
      <span>Texture memory</span><b>0 (shared resident atlas)</b>
      <span>Draw path</span><b>{s.drawPath}</b>
      <span>Bounds</span><b>{s.bounds.min.map(v => v.toFixed(2)).join(', ')} → {s.bounds.max.map(v => v.toFixed(2)).join(', ')}</b>
    </div>
    <div className="budget"><div className="bar" style={{ width: pct + '%', background: s.engineVertices > b.hardVertices ? '#e5484d' : s.engineVertices > b.targetVertices ? '#f5a524' : '#46a758' }} /></div>
    <div className="small muted">{b.label} budget {fmt(b.targetVertices)} (hard {fmt(b.hardVertices)}). {b.note} Frame time is not predicted from polygon counts; measure on device.</div>
    <h4>Optimize (non-destructive: settings, not edits)</h4>
    <label className="field">LOD factor {settings.lodFactor.toFixed(2)} → {fmt(merged.stats.triangles)} tris (full detail: {fmt(fullTris)})<input type="range" min={0.3} max={1} step={0.05} value={settings.lodFactor} onChange={e => setSettings({ ...settings, lodFactor: +e.target.value })} /></label>
    <label className="chk"><input type="checkbox" checked={settings.mergeByMaterial} onChange={e => setSettings({ ...settings, mergeByMaterial: e.target.checked })} />Merge parts sharing a material</label>
    <div className="small muted">Normals are always recomputed from geometry (per-part smoothing angle); degenerate triangles are removed and reported; duplicate triangles are reported.</div>
    <h4>Issues ({merged.issues.length})</h4>
    {merged.issues.map((i, k) => <div key={k} className={'issue ' + i.severity}><b>{i.severity}</b> {i.part && <span className="pill">{i.part}</span>} {i.message} <span className="muted">[{i.code}]</span></div>)}
    <h4>What will look different in the engine</h4>
    {merged.differences.map((d, k) => <div key={k} className="small">• {d}</div>)}
  </section>;
}

function ProvidersPanel({ providers, setProviders }: { providers: any[]; setProviders: (p: any[]) => void }) {
  const upd = async (id: string, patch: any) => setProviders(await forge('providers:update', id, patch));
  return <section>
    <h3>AI providers</h3>
    <p className="small muted">The built-in interpreter is local and free. Language-model providers only propose structured edit operations (validated before anything changes); none can run commands, generate meshes, or read your files. They receive a compact parameter summary, never mesh buffers or repository source. Remote providers need opt-in here and approval per request.</p>
    {providers.map(p => <div key={p.id} className="mat">
      <div className="row"><b className="grow">{p.label}</b><label className="chk"><input type="checkbox" checked={p.enabled} disabled={p.id === 'rules'} onChange={e => upd(p.id, { enabled: e.target.checked })} />enabled</label></div>
      <div className="small muted">Capabilities: structured edits{p.capabilities.meshGeneration ? ', mesh generation' : ''} · mesh generation ✖ · rigging ✖ · {p.capabilities.runsLocally ? 'local' : 'REMOTE'}</div>
      {p.kind !== 'rules' && <>
        <label className="field">Endpoint<input value={p.baseUrl} onChange={e => upd(p.id, { baseUrl: e.target.value })} /></label>
        <label className="field">Model<input value={p.model} onChange={e => upd(p.id, { model: e.target.value })} /></label>
        {p.isRemote && <><label className="field">API key env var<input value={p.apiKeyEnv ?? ''} onChange={e => upd(p.id, { apiKeyEnv: e.target.value })} /></label>
          <label className="chk"><input type="checkbox" checked={p.allowRemote} onChange={e => upd(p.id, { allowRemote: e.target.checked })} />Allow remote requests (still asks per request)</label></>}
        <div className="numrow"><span>Max tokens</span><input type="number" value={p.limits.maxTokens} onChange={e => upd(p.id, { limits: { maxTokens: +e.target.value } })} /><span>Calls/session</span><input type="number" value={p.limits.maxCallsPerSession} onChange={e => upd(p.id, { limits: { maxCallsPerSession: +e.target.value } })} /></div>
        <div className="numrow"><span>Retries</span><input type="number" value={p.limits.maxRetries} onChange={e => upd(p.id, { limits: { maxRetries: +e.target.value } })} /><span>$ limit</span><input type="number" step={0.1} value={p.limits.maxCostUsdPerSession} onChange={e => upd(p.id, { limits: { maxCostUsdPerSession: +e.target.value } })} /><span>$/1k tok</span><input type="number" step={0.001} value={p.limits.costPer1kTokensUsd} onChange={e => upd(p.id, { limits: { costPer1kTokensUsd: +e.target.value } })} /></div>
        <div className="small muted">This session: {p.callsThisSession} call(s), ~${p.estCostThisSession.toFixed(4)}</div>
        <button className="sm danger" onClick={async () => setProviders(await forge('providers:revoke', p.id))}>Revoke</button>
      </>}
    </div>)}
    <h4>Creation backends</h4>
    <div className="small">✔ Procedural templates (golden chicken, ramen bowl) · ✔ Parametric primitives (box, blob/superellipsoid, lathe, tube, extrude, plate) · ✔ OBJ import (geometry only, no scripts) · ✖ Blender automation (not yet integrated) · ✖ Text/image-to-3D services (none configured)</div>
  </section>;
}

function NewAssetDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (t: string, id: string, name: string, preset?: string) => void }) {
  const [t, setT] = useState(Object.keys(TEMPLATES)[0]); const [id, setId] = useState(''); const [name, setName] = useState('');
  const presets = TEMPLATES[t]?.presets ?? []; const [preset, setPreset] = useState('');
  return <div className="modal" onClick={onClose}><div className="dialog" onClick={e => e.stopPropagation()}>
    <h3>New asset</h3>
    <div className="tiles">{[...Object.values(TEMPLATES).filter(x => !x.hidden), { id: 'blank', name: 'Blank (primitives)', description: 'Start from one box and build with parametric parts or import an OBJ.', category: 'prop' } as any].map(x => <div key={x.id} className={'tile ' + (t === x.id ? 'on' : '')} onClick={() => { setT(x.id); setPreset(''); if (!id) setId(x.id); }}><b>{x.name}</b><div className="small muted">{x.category}</div><div className="small">{x.description}</div></div>)}</div>
    {presets.length > 0 && <label className="field">Preset<select value={preset} onChange={e => { setPreset(e.target.value); const pr = presets.find(p => p.id === e.target.value); if (pr) { setId(pr.id); setName(pr.name.replace(/ (Pd+)$/, '')); } }}><option value="">Template defaults</option>{presets.map(p => <option key={p.id} value={p.id}>{p.name} — {p.description}</option>)}</select></label>}
    <label className="field">Asset id<input value={id} placeholder={t} onChange={e => setId(e.target.value)} /></label>
    <label className="field">Display name<input value={name} onChange={e => setName(e.target.value)} /></label>
    <div className="small muted">Templates are original Ramen Forge designs built from parametric geometry (no external models).</div>
    <div className="row"><button className="primary" onClick={() => onCreate(t, id || t, name, preset || undefined)}>Create</button><button onClick={onClose}>Cancel</button></div>
  </div></div>;
}
