// Resolve a document into its concrete part list: template parts (built from
// semantic template params) + per-part overrides + user parts.
import type { AssetDoc, PartDoc, Transform } from './doc';
import { TEMPLATES } from './templates';

export function mergePart(base: PartDoc, o: Partial<PartDoc> | undefined): PartDoc {
  if (!o) return base;
  const t: Transform = o.transform ? {
    t: (o.transform.t ?? base.transform.t), r: (o.transform.r ?? base.transform.r), s: (o.transform.s ?? base.transform.s),
  } : base.transform;
  return {
    ...base, ...o,
    params: { ...base.params, ...(o.params ?? {}) },
    deform: o.deform ? { ...(base.deform ?? {}), ...o.deform } : base.deform,
    transform: t,
    id: base.id,
  };
}

export function templateParts(doc: AssetDoc, pose?: unknown): PartDoc[] {
  if (!doc.template) return [];
  const t = TEMPLATES[doc.template.id];
  if (!t) throw new Error(`Unknown template '${doc.template.id}'`);
  return t.build({ ...t.defaults, ...doc.template.params, __templateVersion: doc.template.version, ...(pose ? { __pose: pose } : {}) });
}

/** pose: optional animation pose for templates with a rig (player). */
export function resolveParts(doc: AssetDoc, pose?: unknown): PartDoc[] {
  const out = templateParts(doc, pose).map(p => mergePart(p, doc.overrides[p.id]));
  for (const p of doc.parts) out.push(mergePart(p, doc.overrides[p.id]));
  return out;
}

export function isTemplatePart(doc: AssetDoc, id: string) {
  return templateParts(doc).some(p => p.id === id);
}
