// three.js viewport. Editor views (shaded / wireframe / normals / UV /
// silhouette) render the COMPILED engine triangle lists, not the authoring
// primitives, so what you see is what exports. The "engine" mode renders the
// same packed LitVertex data with the engine's own GLSL from gfx.h and the
// engine's oblique camera uniforms: an approximation fixture, not a device capture.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { CompileResult } from '../core/compile';
import { packLit } from '../core/compile';
import { buildAlbedoAtlas } from '../core/atlas';
import { ENGINE } from '../core/engineContract';
import type { Transform } from '../core/doc';

export type ViewMode = 'shaded' | 'wireframe' | 'normals' | 'uv' | 'silhouette' | 'engine';
export type ViewPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'oblique' | 'three-quarter';
export interface EngineShader { vertexBody: string; fragmentBody: string; defines: string }
export interface EngineView { width: number; height: number; zoom: number; indoor: boolean; floor: boolean; panZ: number; panX?: number }

const F = ENGINE.meshVertexFloats;

export class Viewport {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); engineScene = new THREE.Scene();
  persp: THREE.PerspectiveCamera; ortho: THREE.OrthographicCamera; camera: THREE.Camera;
  controls: OrbitControls; gizmo: TransformControls; proxy = new THREE.Object3D();
  root = new THREE.Group(); helpers = new THREE.Group(); engineRoot = new THREE.Group();
  grid: THREE.GridHelper; box = new THREE.Box3Helper(new THREE.Box3(), 0xffcc44);
  sun = new THREE.DirectionalLight(0xfff1dd, 1.6); hemi = new THREE.HemisphereLight(0xc8d4ff, 0x40342a, 0.9);
  mode: ViewMode = 'shaded'; showGrid = true; showBox = false; showNormals = false;
  meshes = new Map<string, THREE.Mesh>(); selected: string | null = null;
  shader: EngineShader | null = null; engineView: EngineView = { width: 1280, height: 720, zoom: 1, indoor: false, floor: true, panZ: 0 };
  onSelect?: (id: string | null) => void; onTransform?: (id: string, t: Transform) => void;
  partTransforms = new Map<string, Transform>();
  private uvTex: THREE.Texture; private atlasTex: THREE.DataTexture; private whiteTex: THREE.DataTexture;
  private ro: ResizeObserver; private dragging = false; private disposed = false;
  last?: CompileResult;
  /** live engine frames (from the engine runtime host) replace the compiled preview in engine mode */
  engineLive = false; private liveMesh: THREE.Mesh | null = null;
  setEngineLive(on: boolean) {
    this.engineLive = on;
    if (!on && this.liveMesh) { this.engineRoot.remove(this.liveMesh); this.liveMesh.geometry.dispose(); this.liveMesh = null; if (this.last) this.setCompiled(this.last, this.partTransforms); }
  }
  /** Draw a raw LitVertex buffer (15 floats per vertex, gfx.h layout) with the engine shader. */
  setEngineFrame(lit: Float32Array, pan?: [number, number]) {
    if (!this.engineLive) return;
    if (pan) this.engineView = { ...this.engineView, panX: pan[0], panZ: pan[1] };
    if (!this.liveMesh) {
      for (const c of [...this.engineRoot.children]) if (!(c as THREE.Mesh).userData.floor) this.engineRoot.remove(c);
      this.liveMesh = new THREE.Mesh(new THREE.BufferGeometry()); this.liveMesh.frustumCulled = false; this.engineRoot.add(this.liveMesh);
    }
    const g = this.liveMesh.geometry; const old = g.getAttribute('p') as THREE.InterleavedBufferAttribute | undefined;
    if (old && old.data.array.length === lit.length) { (old.data.array as Float32Array).set(lit); old.data.needsUpdate = true; }
    else {
      const ib = new THREE.InterleavedBuffer(new Float32Array(lit), 15); ib.setUsage(THREE.DynamicDrawUsage);
      for (const [name, size, off] of [['p', 3, 0], ['position', 3, 0], ['n', 3, 3], ['base', 3, 6], ['shade', 1, 9], ['uv', 2, 10], ['material', 3, 12]] as const) g.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, size, off));
    }
    g.setDrawRange(0, lit.length / 15);
    const m = this.engineMaterial(); if (m) { (this.liveMesh.material as THREE.Material)?.dispose?.(); this.liveMesh.material = m; for (const c of this.engineRoot.children as THREE.Mesh[]) if (c.userData.floor) c.material = m; }
  }

  constructor(public el: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(this.renderer.domElement);
    this.persp = new THREE.PerspectiveCamera(35, 1, 0.01, 200); this.persp.position.set(4, 3.2, 6);
    this.ortho = new THREE.OrthographicCamera(-3, 3, 3, -3, -100, 100);
    this.camera = this.persp;
    this.controls = new OrbitControls(this.persp, this.renderer.domElement); this.controls.target.set(0, 1, 0); this.controls.enableDamping = true;
    this.gizmo = new TransformControls(this.persp, this.renderer.domElement);
    this.gizmo.addEventListener('dragging-changed', (e: any) => {
      this.controls.enabled = !e.value; this.dragging = e.value;
      if (!e.value && this.selected) this.emitTransform();
    });
    this.scene.add(this.proxy, this.gizmo.getHelper());
    this.scene.background = new THREE.Color(0x1b1e26);
    this.grid = new THREE.GridHelper(16, 32, 0x5a6378, 0x2c313d);
    this.scene.add(this.grid, this.root, this.helpers, this.hemi, this.sun, this.sun.target, this.box);
    this.setSun(ENGINE.sunDir);
    this.engineScene.add(this.engineRoot);
    this.engineScene.background = new THREE.Color(0.025, 0.035, 0.055); // native.cpp glClearColor
    // UV checker
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#e8e8e8' : '#e0457b'; g.fillRect(x * 32, y * 32, 32, 32); }
    g.fillStyle = '#2050ff'; g.fillRect(0, 0, 32, 32);
    this.uvTex = new THREE.CanvasTexture(c); this.uvTex.colorSpace = THREE.SRGBColorSpace;
    this.atlasTex = new THREE.DataTexture(buildAlbedoAtlas(), 256, 256, THREE.RGBAFormat);
    this.atlasTex.wrapS = this.atlasTex.wrapT = THREE.RepeatWrapping; this.atlasTex.magFilter = THREE.LinearFilter; this.atlasTex.minFilter = THREE.LinearMipmapLinearFilter; this.atlasTex.generateMipmaps = true; this.atlasTex.flipY = false; this.atlasTex.needsUpdate = true;
    this.whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.whiteTex.needsUpdate = true;
    this.renderer.domElement.addEventListener('pointerdown', e => this.pick(e));
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el);
    this.resize(); this.loop();
  }

  dispose() { this.disposed = true; this.ro.disconnect(); this.renderer.dispose(); this.renderer.domElement.remove(); }

  setSun(d: readonly number[]) { const v = new THREE.Vector3(d[0], d[1], d[2]).normalize().multiplyScalar(10); this.sun.position.copy(v); this.sun.target.position.set(0, 0, 0); }
  setLighting(sun: number, ambient: number) { this.sun.intensity = sun; this.hemi.intensity = ambient; }

  resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight);
    if (this.mode === 'engine') {
      const ev = this.engineView; const s = Math.min(w / ev.width, h / ev.height);
      this.renderer.setPixelRatio(1); this.renderer.setSize(ev.width, ev.height, false);
      Object.assign(this.renderer.domElement.style, { width: `${Math.floor(ev.width * s)}px`, height: `${Math.floor(ev.height * s)}px`, imageRendering: 'pixelated' });
    } else {
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); this.renderer.setSize(w, h, false);
      Object.assign(this.renderer.domElement.style, { width: `${w}px`, height: `${h}px`, imageRendering: 'auto' });
      this.persp.aspect = w / h; this.persp.updateProjectionMatrix();
      const half = (this.ortho.top - this.ortho.bottom) / 2;
      this.ortho.left = -half * w / h; this.ortho.right = half * w / h; this.ortho.updateProjectionMatrix();
    }
  }

  setMode(m: ViewMode) { this.mode = m; this.applyMaterials(); this.resize(); }
  setProjection(p: 'persp' | 'ortho') {
    const from = this.camera; const target = this.controls.target.clone();
    this.camera = p === 'persp' ? this.persp : this.ortho;
    this.camera.position.copy(from.position); (this.camera as any).up.set(0, 1, 0); this.camera.lookAt(target);
    this.controls.object = this.camera as any; (this.gizmo as any).camera = this.camera;
    this.resize();
  }
  view(v: ViewPreset) {
    const b = this.last ? this.last.stats.bounds : { min: [-1, 0, -1], max: [1, 2, 1] };
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const r = Math.max(0.5, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
    const dist = r * 3.2;
    const dirs: Record<ViewPreset, [number, number, number]> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0.0001], oblique: [0, ENGINE.camera.tiltZ, ENGINE.camera.tiltY], 'three-quarter': [0.7, 0.45, 0.8] };
    const d = new THREE.Vector3(...dirs[v]).normalize();
    this.controls.target.copy(c); this.camera.position.copy(c.clone().addScaledVector(d, dist));
    this.ortho.top = r * 1.15; this.ortho.bottom = -r * 1.15; this.resize();
    this.camera.lookAt(c); this.controls.update();
  }

  /** Display a compile result (unmerged: one three mesh per compiled part). */
  setCompiled(r: CompileResult, transforms: Map<string, Transform>) {
    this.last = r; this.partTransforms = transforms;
    for (const m of this.meshes.values()) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.root.clear(); this.meshes.clear(); this.helpers.clear();
    if (this.engineLive) { for (const c of [...this.engineRoot.children]) if (c !== this.liveMesh && !(c as THREE.Mesh).userData.floor) this.engineRoot.remove(c); }
    else { this.engineRoot.clear(); this.liveMesh = null; }
    for (const p of r.parts) {
      const n = p.vertices.length / F; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { pos.set(p.vertices.subarray(i * F, i * F + 3), i * 3); nor.set(p.vertices.subarray(i * F + 3, i * F + 6), i * 3); uv[i * 2] = p.vertices[i * F + 7]; uv[i * 2 + 1] = p.vertices[i * F + 8]; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo); mesh.userData = { part: p };
      this.root.add(mesh); for (const id of p.partIds) this.meshes.set(id, mesh);
      // engine fixture mesh: exact packed LitVertex attributes
      const lit = packLit(p); const eg = new THREE.BufferGeometry();
      const attr = (o: number, k: number) => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * k + j] = lit[i * 15 + o + j]; return new THREE.BufferAttribute(a, k); };
      eg.setAttribute('p', attr(0, 3)); eg.setAttribute('n', attr(3, 3)); eg.setAttribute('base', attr(6, 3)); eg.setAttribute('shade', attr(9, 1)); eg.setAttribute('uv', attr(10, 2)); eg.setAttribute('material', attr(12, 3));
      eg.setAttribute('position', attr(0, 3));
      const em = new THREE.Mesh(eg); em.frustumCulled = false; if (!this.engineLive) this.engineRoot.add(em);
    }
    if (this.engineView.floor && !this.engineRoot.children.some(c => (c as THREE.Mesh).userData.floor)) this.engineRoot.add(this.engineFloor());
    this.applyMaterials(); this.updateHelpers(); this.attachGizmo();
  }

  private engineFloor() {
    // the arena ground: a 16 x 12 quad at y = 0 (the shader adds the tile grout itself)
    const q = [[-8, -6], [8, -6], [8, 6], [-8, -6], [8, 6], [-8, 6]];
    const n = q.length; const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), B = new Float32Array(n * 3), S = new Float32Array(n), U = new Float32Array(n * 2), M = new Float32Array(n * 3);
    q.forEach(([x, z], i) => { P.set([x, 0, z], i * 3); N.set([0, 1, 0], i * 3); B.set([0.5, 0.48, 0.44], i * 3); S[i] = 1; U.set([(x + 8) / 16, (z + 6) / 12], i * 2); M.set([4, 1, 0], i * 3); });
    for (const [k, a, s] of [['p', P, 3], ['position', P, 3], ['n', N, 3], ['base', B, 3], ['shade', S, 1], ['uv', U, 2], ['material', M, 3]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, s));
    const m = new THREE.Mesh(g); m.frustumCulled = false; m.userData.floor = true; return m;
  }

  private engineMaterial(): THREE.Material | null {
    if (!this.shader) return null;
    const ev = this.engineView; const aspect = ev.width / ev.height;
    const halfHeight = Math.max(ENGINE.camera.baseHalfHeight, 9 / aspect) / ev.zoom; // native.cpp viewHalfHeight()
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: this.shader.defines + this.shader.vertexBody,
      fragmentShader: 'precision mediump float;\n' + this.shader.defines + this.shader.fragmentBody,
      uniforms: {
        cam: { value: new THREE.Vector4(ev.panX ?? 0, ev.panZ, ENGINE.camera.tiltY, ENGINE.camera.tiltZ) },
        projection: { value: new THREE.Vector3(ENGINE.camera.offsetY, 1 / (halfHeight * aspect), 1 / halfHeight) },
        indoor: { value: ev.indoor ? 1 : 0 }, shadow: { value: 0 }, shadowMatrix: { value: new THREE.Matrix4() },
        albedoAtlas: { value: this.atlasTex }, texturesOn: { value: 1 }, shadowMap: { value: this.whiteTex }, shadowOn: { value: 0 },
      },
      side: THREE.DoubleSide, depthTest: true,
    });
  }

  applyMaterials() {
    const sel = this.selected;
    const engineMat = this.mode === 'engine' ? this.engineMaterial() : null;
    for (const m of this.engineRoot.children as THREE.Mesh[]) { (m.material as THREE.Material)?.dispose?.(); if (engineMat) m.material = engineMat; }
    for (const mesh of this.root.children as THREE.Mesh[]) {
      const p = mesh.userData.part; const isSel = !!sel && p.partIds.includes(sel);
      (mesh.material as THREE.Material)?.dispose?.();
      let mat: THREE.Material;
      switch (this.mode) {
        case 'wireframe': mat = new THREE.MeshBasicMaterial({ color: isSel ? 0xffcc44 : new THREE.Color(...(p.color as [number, number, number])), wireframe: true }); break;
        case 'normals': mat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide }); break;
        case 'uv': mat = new THREE.MeshBasicMaterial({ map: this.uvTex, side: THREE.DoubleSide }); break;
        case 'silhouette': mat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }); break;
        default: mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...(p.color as [number, number, number])), roughness: p.roughness, metalness: p.metalness, flatShading: false, side: THREE.DoubleSide, emissive: isSel ? new THREE.Color(0x553300) : new THREE.Color(0) });
      }
      mesh.material = mat;
    }
    this.scene.background = new THREE.Color(this.mode === 'silhouette' ? 0xf2efe6 : 0x1b1e26);
    this.grid.visible = this.showGrid && this.mode !== 'silhouette';
  }

  updateHelpers() {
    this.helpers.clear();
    if (this.showNormals && this.last) {
      const pts: number[] = [];
      for (const p of this.last.parts) for (let i = 0; i < p.vertices.length; i += F * 3) {
        // one normal per triangle (corner 0) keeps the overlay readable
        const x = p.vertices[i], y = p.vertices[i + 1], z = p.vertices[i + 2];
        pts.push(x, y, z, x + p.vertices[i + 3] * 0.08, y + p.vertices[i + 4] * 0.08, z + p.vertices[i + 5] * 0.08);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      this.helpers.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x44ddff })));
    }
    if (this.last) { const b = this.last.stats.bounds; this.box.box.set(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)); }
    this.box.visible = this.showBox;
    this.grid.visible = this.showGrid && this.mode !== 'silhouette';
  }

  select(id: string | null) { this.selected = id; this.applyMaterials(); this.attachGizmo(); }
  setGizmoMode(m: 'translate' | 'rotate' | 'scale' | 'off') {
    if (m === 'off') { this.gizmo.detach(); this.gizmo.enabled = false; return; }
    this.gizmo.enabled = true; this.gizmo.setMode(m); this.attachGizmo();
  }
  private attachGizmo() {
    if (this.dragging) return;
    const t = this.selected ? this.partTransforms.get(this.selected) : undefined;
    if (!t || !this.gizmo.enabled || this.mode === 'engine') { this.gizmo.detach(); return; }
    this.proxy.position.set(...t.t); this.proxy.rotation.set(...(t.r.map(d => d * Math.PI / 180) as [number, number, number]), 'XYZ'); this.proxy.scale.set(...t.s);
    this.gizmo.attach(this.proxy);
  }
  private emitTransform() {
    const r2 = (x: number) => Math.round(x * 10000) / 10000;
    const t: Transform = { t: this.proxy.position.toArray().map(r2) as any, r: [this.proxy.rotation.x, this.proxy.rotation.y, this.proxy.rotation.z].map(a => r2(a * 180 / Math.PI)) as any, s: this.proxy.scale.toArray().map(r2) as any };
    if (this.selected) this.onTransform?.(this.selected, t);
  }
  private pick(e: PointerEvent) {
    if (this.mode === 'engine' || e.button !== 0 || this.dragging) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObjects(this.root.children, false)[0];
    const start = { x: e.clientX, y: e.clientY };
    const up = (u: PointerEvent) => {
      window.removeEventListener('pointerup', up);
      if (Math.hypot(u.clientX - start.x, u.clientY - start.y) > 4 || (this.gizmo as any).axis) return; // orbit drag or gizmo
      const p = hit?.object.userData.part; this.onSelect?.(p ? p.partIds[0] : null);
    };
    window.addEventListener('pointerup', up);
  }

  private loop = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    this.controls.update();
    if (this.mode === 'engine' && this.shader) this.renderer.render(this.engineScene, this.persp); // camera unused: the engine shader projects itself
    else this.renderer.render(this.scene, this.camera);
  };
  renderNow() { if (this.mode === 'engine' && this.shader) this.renderer.render(this.engineScene, this.persp); else this.renderer.render(this.scene, this.camera); }
  snapshot(): string { this.renderNow(); return this.renderer.domElement.toDataURL('image/png'); }

  /** Low-res binary silhouette from the front for similarity checks. */
  silhouetteMask(r: CompileResult, size = 48): Uint8Array {
    const rt = new THREE.WebGLRenderTarget(size, size); const sc = new THREE.Scene(); sc.background = new THREE.Color(0xffffff);
    const mat = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide });
    for (const p of r.parts) { const n = p.vertices.length / F; const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set(p.vertices.subarray(i * F, i * F + 3), i * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sc.add(new THREE.Mesh(g, mat)); }
    const b = r.stats.bounds; const h = Math.max(b.max[1] - b.min[1], b.max[0] - b.min[0]) / 2 * 1.05; const cy = (b.max[1] + b.min[1]) / 2, cx = (b.max[0] + b.min[0]) / 2;
    const cam = new THREE.OrthographicCamera(cx - h, cx + h, cy + h, cy - h, -100, 100); cam.position.set(0, 0, 50); cam.lookAt(0, 0, 0);
    this.renderer.setRenderTarget(rt); this.renderer.render(sc, cam);
    const px = new Uint8Array(size * size * 4); this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    this.renderer.setRenderTarget(null); rt.dispose();
    const mask = new Uint8Array(size * size); for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4] < 128 ? 1 : 0;
    return mask;
  }
}

export function maskIoU(a: Uint8Array, b: Uint8Array) {
  let i = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++; }
  return u ? i / u : 1;
}
