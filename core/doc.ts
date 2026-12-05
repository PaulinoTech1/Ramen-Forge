// The editable asset document (the source of truth that is saved, versioned
// and edited by humans and by structured AI operations). It is deliberately
// NOT the engine representation: the compiler (compile.ts) turns it into the
// engine's triangle-list ramen::Model.
import type { Deform, Vec2, Vec3 } from './geom';

export const DOC_SCHEMA_VERSION = 1;

export type GeneratorKind = 'box' | 'blob' | 'lathe' | 'cylinder' | 'tube' | 'extrude' | 'plate' | 'custom';
export type TextureKind = 'flat' | 'brick' | 'stone' | 'wood' | 'metal' | 'ground' | 'water' | 'foliage' | 'glass';
export type AssetCategory = 'prop' | 'character' | 'boss' | 'environment';

export interface Transform { t: Vec3; r: Vec3; s: Vec3 } // r = degrees, Euler XYZ (three.js order)

export interface PartDoc {
  id: string;
  name: string;
  kind: GeneratorKind;
  params: Record<string, any>;
  deform?: Deform;
  transform: Transform;
  material: string;
  mirror?: boolean; // also emit a copy mirrored across x = 0 (same engine part)
  smoothAngle?: number; // degrees; 0 = flat shaded
  parent?: string; // transform is relative to the parent part's transform
  hidden?: boolean;
  role?: string; // semantic role: head, beak, wing, crest...
  placeholder?: boolean; // marks blockout geometry that is not intended as final art
  shade?: { min: number; max: number; invertY?: boolean }; // baked per-vertex AO & stylized gradient into MeshVertex.shade
}

export interface MaterialDoc {
  id: string;
  name: string;
  color: Vec3; // linear-ish 0..1, same space the engine's ModelPart r,g,b uses
  roughness: number;
  metalness: number;
  texture: TextureKind;
  // Authoring-only properties the current engine cannot render. The compiler
  // reports them; it never drops them silently.
  emissive?: number; // 0..1
  opacity?: number; // 0..1
}

export interface TemplateRef { id: string; version: number; params: Record<string, number | string | boolean> }

export interface AssetDoc {
  schemaVersion: number;
  assetId: string;
  name: string;
  category: AssetCategory;
  tags: string[];
  template?: TemplateRef;
  overrides: Record<string, Partial<PartDoc>>; // per template-part edits, keyed by part id
  parts: PartDoc[]; // user-authored / imported parts
  materials: Record<string, MaterialDoc>;
  provenance: { createdBy: string; backend: string; license: string; sources: string[] };
  notes?: string;
  group?: string; // related-asset group (e.g. "golden_chicken")
  variantOf?: string; // asset id this is a variant of
  animations?: import('./anim').ClipDoc[]; // keyframed pose clips (player rig)
}

export const identity = (): Transform => ({ t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] });

export function newDoc(assetId: string, name: string, category: AssetCategory): AssetDoc {
  return {
    schemaVersion: DOC_SCHEMA_VERSION, assetId, name, category, tags: [],
    overrides: {}, parts: [],
    materials: { default: { id: 'default', name: 'Default', color: [0.8, 0.8, 0.8], roughness: 0.85, metalness: 0, texture: 'flat' } },
    provenance: { createdBy: 'Ramen Forge', backend: 'manual', license: 'original', sources: [] },
  };
}

export const ASSET_ID_RE = /^[a-z][a-z0-9_]{0,47}$/;
export function sanitizeId(s: string) {
  const id = s.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').replace(/^([0-9])/, 'a_$1').slice(0, 48);
  return id || 'asset';
}

export type { Vec2, Vec3, Deform };
