import type { AssetCategory, MaterialDoc, PartDoc, TextureKind, Transform } from '../doc';

export interface ParamSpec {
  key: string; label: string; min: number; max: number; step?: number;
  group?: string;
  options?: string[]; // named choices for integer params (shown as a dropdown)
  synonyms?: string[]; // natural-language words that refer to this parameter
  /** Words meaning "increase" for this param when they differ from the default (e.g. "older" for age). */
  upWords?: string[]; downWords?: string[];
}

export interface Template {
  id: string; version: number; name: string; category: AssetCategory;
  description: string;
  backend: 'procedural-template';
  defaults: Record<string, number>;
  params: ParamSpec[];
  materials: () => Record<string, MaterialDoc>;
  build: (p: Record<string, any>) => PartDoc[];
  /** named starting points (e.g. the twelve players); applying one sets params + material colours */
  presets?: TemplatePreset[];
  /** kept only so older documents still resolve; not offered for new assets */
  hidden?: boolean;
  /** part-name synonyms for NL targeting: role -> words */
  aliases?: Record<string, string[]>;
}

export interface TemplatePreset { id: string; name: string; description: string; params: Record<string, number>; materials: () => Record<string, MaterialDoc> }

export const T = (t: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]): Transform => ({ t, r, s });

export function mat(id: string, name: string, color: [number, number, number], o: Partial<MaterialDoc> = {}): MaterialDoc {
  return { id, name, color, roughness: 0.85, metalness: 0, texture: 'flat' as TextureKind, ...o };
}

export function P(id: string, name: string, kind: PartDoc['kind'], params: Record<string, any>, transform: Transform, material: string, extra: Partial<PartDoc> = {}): PartDoc {
  return { id, name, kind, params, transform, material, ...extra };
}
