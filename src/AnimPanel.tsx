import { useEffect, useRef, useState } from 'react';
import type { AssetDoc } from '../core/doc';
import type { Op } from '../core/ops';
import { BOSS_FIELDS, REST_BOSS_POSE, POSE_FIELDS, checkClip, clipsOf, defaultPlayerClips, sampleClip, supportsPoses, type ClipDoc, type Pose } from '../core/anim';
import { defaultBossClips, isBossRig } from '../core/bossAnim';
import { ANIM_FPS, frameTimes } from '../core/animExport';
import { fingerprint } from '../core/hash';

export interface EngineBridge {
  start: () => Promise<any>; stop: () => Promise<void>;
  frame: (reqs: { kind: 'pose' | 'static' | 'egg'; a: number[] }[]) => Promise<Float32Array>;
  show: (on: boolean, zoom: number) => Promise<boolean>; draw: (lit: Float32Array, pan: [number, number]) => void;
}

// A tiny stand-in for the game loop: it only decides WHERE June is and WHICH clip plays,
// using the game's own numbers (arena.h: walk 4 units/s, dodge 0.18 s at 10 units/s, egg 12-18 units/s).
// Every vertex drawn comes from the engine runtime.
export function arenaScript(T: number) {
  const R = 3, walkSpeed = 4, w = walkSpeed / R;
  const walkEnd = 4, dodgeEnd = walkEnd + 0.4, chargeEnd = dodgeEnd + 0.8, throwEnd = chargeEnd + 0.66, idleEnd = throwEnd + 1.2;
  const t = T % idleEnd;
  const circle = (tt: number) => { const a = w * tt; return { x: R * Math.sin(a), z: R * Math.cos(a), fx: Math.cos(a), fz: -Math.sin(a) }; };
  const end = circle(walkEnd); const rot = Math.atan2(end.fx, end.fz);
  if (t < walkEnd) { const c = circle(t); return { clip: 'walk', ct: t, x: c.x, z: c.z, rot: Math.atan2(c.fx, c.fz), label: 'walking (4 units/s)' } as any; }
  const dodgeDist = 10 * Math.min(0.18, Math.max(0, t - walkEnd));
  const p = { x: end.x + end.fx * Math.min(1.8, dodgeDist), z: end.z + end.fz * Math.min(1.8, dodgeDist) };
  if (t < dodgeEnd) return { clip: 'dodge', ct: t - walkEnd, ...p, rot, label: 'dodge (0.18 s burst at 10 units/s)' } as any;
  if (t < chargeEnd) return { clip: 'throw_charge', ct: t - dodgeEnd, ...p, rot, label: 'charging the throw' } as any;
  if (t < throwEnd) {
    const ct = t - chargeEnd; const flying = ct > 0.42 ? ct - 0.42 : -1;
    const egg = flying >= 0 ? [p.x + end.fx * (0.6 + 15 * flying), 0.95, p.z + end.fz * (0.6 + 15 * flying)] : undefined;
    return { clip: 'throw', ct, ...p, rot, egg, label: flying >= 0 ? 'egg in flight (15 units/s)' : 'throwing' } as any;
  }
  return { clip: 'idle', ct: t - throwEnd, ...p, rot, label: 'idle' } as any;
}

type EditFn = (ops: Op[], label: string, source?: 'user' | 'ai', key?: string) => boolean;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export default function AnimPanel({ doc, edit, setPose, poseVertices, engine }: { doc: AssetDoc; edit: EditFn; setPose: (p: Pose | null) => void; poseVertices: number; engine: EngineBridge }) {
  const clips = clipsOf(doc);
  const boss = isBossRig(doc);
  const fireIndex = clips.findIndex(c => c.id === 'black_flame_loop');
  const [ci, setCi] = useState(() => Math.max(0, fireIndex));
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(fireIndex >= 0);
  const [speed, setSpeed] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const [preview, setPreview] = useState(true);
  const clip: ClipDoc | undefined = clips[Math.min(ci, clips.length - 1)];
  const last = useRef(0);
  const [eng, setEng] = useState<null | { info: any; mode: 'inplace' | 'arena'; zoom: number }>(null);
  const [engBusy, setEngBusy] = useState(''); const [engErr, setEngErr] = useState(''); const [engStat, setEngStat] = useState({ ms: 0, verts: 0, label: '' });
  const engRef = useRef(eng); engRef.current = eng; const tRef = useRef(t); tRef.current = t; const ciRef = useRef(ci); ciRef.current = ci;
  useEffect(() => { setEng(null); setPlaying(fireIndex >= 0); setCi(Math.max(0, fireIndex)); setT(0); setSel(null); setPose(null); void engine.show(false, 1); }, [doc.assetId]); // eslint-disable-line
  const stale = !!eng && eng.info.sourceHash !== fingerprint(doc);
  async function startEngine(mode: 'inplace' | 'arena', zoom = eng?.zoom ?? (mode === 'arena' ? 1 : 2)) {
    setEngErr(''); setEngBusy('Building the engine runtime from the Ramen Time headers...');
    try { const info = await engine.start(); if (!(await engine.show(true, zoom))) throw new Error('engine shader unavailable'); setEng({ info, mode, zoom }); if (mode === 'arena') setPlaying(false); }
    catch (e: any) { setEngErr(e.message); } finally { setEngBusy(''); }
  }
  async function stopEngine() { setEng(null); await engine.show(false, 1); }
  useEffect(() => {
    if (!eng) return;
    let alive = true; const t0 = performance.now();
    const ids: string[] = eng.info.clips.map((c: any) => c.id);
    const idx = (id: string) => Math.max(0, ids.indexOf(id));
    (async () => {
      while (alive) {
        const e = engRef.current; if (!e) break;
        const f0 = performance.now();
        let reqs: { kind: 'pose' | 'static' | 'egg'; a: number[] }[]; let pan: [number, number] = [0, 0]; let label = '';
        if (e.mode === 'arena') {
          const sc = arenaScript((performance.now() - t0) / 1000);
          reqs = [{ kind: 'pose', a: [idx(sc.clip), sc.ct, sc.x, sc.z, sc.rot] }]; if (sc.egg) reqs.push({ kind: 'egg', a: sc.egg });
          if (e.zoom > 1) pan = [Math.max(-8, Math.min(8, sc.x)), Math.max(-6, Math.min(6, sc.z))]; label = sc.label;
        } else {
          const id = clipsOf(doc)[ciRef.current]?.id ?? ids[0];
          reqs = [{ kind: 'pose', a: [idx(id), tRef.current, 0, 0, 0] }]; label = id + ' @ ' + tRef.current.toFixed(2) + 's';
        }
        try { const lit = await engine.frame(reqs); if (!alive) break; engine.draw(lit, pan); setEngStat({ ms: performance.now() - f0, verts: lit.length / 15, label }); }
        catch (err: any) { setEngErr(err.message); break; }
        await new Promise(r => requestAnimationFrame(() => r(null)));
      }
    })();
    return () => { alive = false; };
  }, [eng?.info?.key, eng?.mode, eng?.zoom]); // eslint-disable-line
  useEffect(() => () => { void engine.show(false, 1); }, []); // eslint-disable-line

  // play loop
  useEffect(() => {
    if (!playing || !clip) return;
    let raf = 0; last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000; last.current = now;
      setT(prev => { let n = prev + dt * speed; if (clip.loop) n = n % clip.duration; else if (n >= clip.duration) { n = clip.duration; setPlaying(false); } return n; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, clip?.id, clip?.duration, clip?.loop, speed]); // eslint-disable-line

  // drive the viewport pose (throttled by React batching to the display rate)
  useEffect(() => { setPose(preview && clip && !eng ? sampleClip(clip, t) : null); }, [t, clip, preview, eng]); // eslint-disable-line
  useEffect(() => () => setPose(null), []); // eslint-disable-line

  if (!supportsPoses(doc)) return <section><h3>Animation</h3><p className="muted">This asset has no rig. Animation is available for anime players and mythic Golden Chicken phases (template v4+).</p></section>;
  if (!clips.length) return <section>
    <h3>Animation</h3>
    <p className="small">Clips are saved in this asset's own file. Start with the motions the game already has states for:</p>
    <ul className="small">{(boss ? defaultBossClips(Number(doc.template!.params.phase)) : defaultPlayerClips()).map(c => <li key={c.id}>{c.name}</li>)}</ul>
    <button className="primary" onClick={() => edit([{ op: 'set', path: ['animations'], value: boss ? defaultBossClips(Number(doc.template!.params.phase)) : defaultPlayerClips() }], 'add template starter clips')}>Add starter clips</button>
  </section>;

  const k = sel !== null ? clip?.keys[sel] : undefined;
  const setClip = (field: string, value: unknown, key?: string) => edit([{ op: 'set', path: ['animations', ci, field], value }], `${clip!.name}: ${field}`, 'user', key);
  const setKeyPose = (field: keyof Pose, value: unknown) => edit([{ op: 'set', path: ['animations', ci, 'keys', sel!, 'pose', field], value }], `${clip!.name} key ${sel}: ${field}`, 'user', `k:${ci}:${sel}:${field}`);
  const checks = clip ? checkClip(clip) : [];
  const sortedKeys = clip ? clip.keys.map((x, i) => ({ ...x, i })).sort((a, b) => a.t - b.t) : [];

  return <section>
    <div className="row"><h3>Animation</h3><span className="grow" /><label className="chk"><input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} />Preview in viewport</label></div>
    <div className="mat">
      <div className="row"><b className="grow">Local engine preview</b>{eng && <span className="pill good">running</span>}</div>
      <div className="muted small">Builds a runtime from your Ramen Time checkout and this asset's export. Every frame is made by the engine's own code (the exported pose function, transformMesh, litVertex) and drawn with the engine's shader and game camera. It's not a phone capture: no shadow map, and a desktop GPU.</div>
      {!eng ? <div className="row"><button className="primary sm" disabled={!!engBusy} onClick={() => startEngine('inplace')}>Play clip in engine</button>{!boss && <button className="sm" disabled={!!engBusy} onClick={() => startEngine('arena')}>Arena demo (walk, dodge, throw)</button>}</div>
        : <div className="row wrap">
          <select className="sm" value={eng.mode} onChange={e => setEng({ ...eng, mode: e.target.value as any })}><option value="inplace">Selected clip at playhead</option>{!boss && <option value="arena">Arena demo</option>}</select>
          <select className="sm" value={eng.zoom} onChange={async e => { const z = +e.target.value; await engine.show(true, z); setEng({ ...eng, zoom: z }); }}><option value={1}>Gameplay camera (zoom 1)</option><option value={2}>Closest camera (zoom 2)</option></select>
          <button className="sm" onClick={stopEngine}>Stop</button>
        </div>}
      {engBusy && <div className="small">{engBusy}</div>}
      {engErr && <div className="bad-box">{engErr}</div>}
      {eng && <div className="kv"><span>Now</span><b>{engStat.label}</b><span>Engine frame</span><b>{engStat.verts.toLocaleString()} vertices in {engStat.ms.toFixed(1)} ms</b><span>Runtime</span><b>{eng.info.reused ? 'cached' : 'built in ' + (eng.info.buildMs / 1000).toFixed(1) + ' s'} · {eng.info.clips.length} clips</b></div>}
      {stale && <div className="warn-box">This asset changed since the engine runtime was built. <a onClick={() => startEngine(eng!.mode)}>Rebuild</a> to see the change in the engine.</div>}
      {eng?.mode === 'inplace' && <div className="muted small">Use Play and the timeline below; the engine draws whatever time the playhead is on.</div>}
    </div>
    <div className="row wrap">{clips.map((c, i) => <button key={c.id} className={'sm ' + (i === ci ? 'primary' : '')} onClick={() => { setCi(i); setT(0); setSel(null); setPlaying(false); }}>{c.name}</button>)}</div>
    {clip && <>
      <div className="row">
        <button className="sm" onClick={() => { if (!playing && !clip.loop && t >= clip.duration) setT(0); setPlaying(!playing); }}>{playing ? '❚❚ Pause' : '► Play'}</button>
        <input className="grow" type="range" min={0} max={clip.duration} step={0.005} value={t} onChange={e => { setPlaying(false); setT(+e.target.value); }} />
        <span className="val small">{t.toFixed(2)}s</span>
        <select className="sm" value={speed} onChange={e => setSpeed(+e.target.value)}>{[0.1, 0.25, 0.5, 1, 2].map(s => <option key={s} value={s}>{s}×</option>)}</select>
      </div>
      <div className="keys">{sortedKeys.map(x => <span key={x.i} title={`key at ${x.t}s`} className={'key ' + (sel === x.i ? 'on' : '')} style={{ left: `${(x.t / clip.duration) * 100}%` }} onClick={() => { setSel(x.i); setT(x.t); setPlaying(false); }} />)}<span className="playhead" style={{ left: `${(t / clip.duration) * 100}%` }} /></div>
      <div className="kv"><span>Engine state</span><b>{clip.engineState ?? '—'}</b><span>Pose cost</span><b>{poseVertices.toLocaleString()} engine vertices</b><span>Baked keyframes</span><b>{frameTimes(clip).length} (≤ {ANIM_FPS} fps, blended at runtime)</b></div>
      <div className="row">
        <label className="field grow">Name<input value={clip.name} onChange={e => setClip('name', e.target.value, `cn:${ci}`)} /></label>
        <label className="field" style={{ width: 80 }}>Duration<input type="number" step={0.02} min={0.1} value={clip.duration} onChange={e => +e.target.value > 0 && setClip('duration', +e.target.value, `cd:${ci}`)} /></label>
        <label className="chk"><input type="checkbox" checked={clip.loop} onChange={e => setClip('loop', e.target.checked)} />Loop</label>
      </div>
      <div className="row">
        <button className="sm" onClick={() => {
          const keys = [...clip.keys, { t: r3(t), pose: sampleClip(clip, t) }];
          if (edit([{ op: 'set', path: ['animations', ci, 'keys'], value: keys }], `${clip.name}: key at ${t.toFixed(2)}s`)) setSel(keys.length - 1);
        }}>+ Key at playhead</button>
        <button className="sm danger" disabled={sel === null || clip.keys.length <= 2} onClick={() => { edit([{ op: 'set', path: ['animations', ci, 'keys'], value: clip.keys.filter((_, i) => i !== sel) }], `${clip.name}: delete key`); setSel(null); }}>Delete key</button>
        <button className="sm" onClick={() => {
          let n = 2; while (clips.some(c => c.id === `${clip.id}_${n}`)) n++;
          edit([{ op: 'set', path: ['animations'], value: [...clips, { ...JSON.parse(JSON.stringify(clip)), id: `${clip.id}_${n}`, name: `${clip.name} ${n}` }] }], `duplicate clip ${clip.name}`); setCi(clips.length);
        }}>Duplicate clip</button>
        <button className="sm danger" disabled={clips.length <= 1} onClick={() => { edit([{ op: 'set', path: ['animations'], value: clips.filter((_, i) => i !== ci) }], `delete clip ${clip.name}`); setCi(0); setSel(null); }}>Delete clip</button>
      </div>
      {k ? <div className="mat">
        <div className="row"><b className="grow">Key {sel}</b>
          <label className="field" style={{ width: 80 }}>Time<input type="number" step={0.01} value={k.t} onChange={e => edit([{ op: 'set', path: ['animations', ci, 'keys', sel!, 't'], value: Math.max(0, Math.min(clip.duration, +e.target.value)) }], 'key time', 'user', `kt:${ci}:${sel}`)} /></label>
          <label className="field" style={{ width: 90 }}>Ease<select value={k.ease ?? 'smooth'} onChange={e => edit([{ op: 'set', path: ['animations', ci, 'keys', sel!, 'ease'], value: e.target.value }], 'key ease')}><option value="smooth">smooth</option><option value="linear">linear</option></select></label>
        </div>
        {POSE_FIELDS.filter(fd => !boss || ['root', 'lean', 'headPitch'].includes(fd.key)).map(fd => fd.kind === 'vec'
          ? <div key={fd.key} className="numrow"><span>{fd.label}</span>{(k.pose[fd.key] as number[]).map((v, i) => <input key={i} type="number" step={fd.step} value={r3(v)} onChange={e => { const n = [...(k.pose[fd.key] as number[])]; n[i] = +e.target.value; if (Number.isFinite(n[i])) setKeyPose(fd.key, n); }} />)}</div>
          : <label key={fd.key} className="slider"><span>{fd.label}</span><input type="range" min={fd.key === 'egg' ? 0.05 : -45} max={fd.key === 'egg' ? 1 : 45} step={fd.step} value={k.pose[fd.key] as number} onChange={e => setKeyPose(fd.key, +e.target.value)} /><span className="val">{r3(k.pose[fd.key] as number)}</span></label>)}
        {boss && BOSS_FIELDS.filter(fd => fd.key !== 'flame' || Number(doc.template!.params.phase) === 2).map(fd => <label key={fd.key} className="slider"><span>{fd.label}</span><input type="range" min={fd.min} max={fd.max} step={fd.step} value={k.pose.boss?.[fd.key] ?? 0} onChange={e => setKeyPose('boss', { ...REST_BOSS_POSE, ...k.pose.boss, [fd.key]: +e.target.value })} /><span className="val">{r3(k.pose.boss?.[fd.key] ?? 0)}</span></label>)}
        {boss ? <div className="muted small">Wing spread, beak opening, head tilt, tail and blackflame curl drive the boss rig. The flames are permanent mesh parts; curl bends and stretches those same meshes.</div> : <div className="muted small">Feet are offsets from the standing foot position (x, lift, z). Hands are positions relative to the shoulder; the arms and legs solve themselves (IK), so the body stays connected.</div>}
      </div> : <div className="muted small">Click a key marker on the timeline to edit its pose.</div>}
      <h4>Checks</h4>
      {checks.map((c, i) => <div key={i} className={'issue ' + c.severity}><b>{c.severity}</b> {c.message}</div>)}
      {clip.notes && <div className="muted small">{clip.notes}</div>}
      <div className="muted small">Export bakes every clip into keyframes and generates <code>pose…(clip, seconds)</code>, which returns an ordinary <code>ramen::Model</code>. The game needs one call site to pick the clip from actor state; Forge does not edit the game.</div>
    </>}
  </section>;
}
