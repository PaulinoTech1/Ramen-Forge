import { DOC_SCHEMA_VERSION, sanitizeId, type AssetDoc } from './doc';
import { TEMPLATES } from './templates';

export function docFromTemplate(templateId: string, assetId?: string, name?: string, params: Record<string, number> = {}, presetId?: string): AssetDoc {
  const t = TEMPLATES[templateId];
  if (!t) throw new Error(`Unknown template '${templateId}'`);
  const preset = presetId ? t.presets?.find(p => p.id === presetId) : undefined;
  if (presetId && !preset) throw new Error(`Unknown preset '${presetId}'`);
  return {
    schemaVersion: DOC_SCHEMA_VERSION,
    assetId: sanitizeId(assetId ?? t.id), name: name ?? t.name, category: t.category, tags: [t.category, t.id, ...(preset ? [preset.id] : [])],
    template: { id: t.id, version: t.version, params: { ...t.defaults, ...(preset?.params ?? {}), ...params } },
    overrides: {}, parts: [], materials: preset ? preset.materials() : t.materials(),
    provenance: { createdBy: 'Ramen Forge', backend: `${t.backend}:${t.id}@${t.version}`, license: 'original (Ramen Forge template)', sources: [] },
  };
}
