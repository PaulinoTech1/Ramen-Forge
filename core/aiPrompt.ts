// Compact scene description + strict output contract for optional language
// model providers. No mesh buffers are ever sent: only parameters, part names,
// roles and materials. The response must be JSON ops, which applyOps validates.
import type { AssetDoc } from './doc';
import type { Op } from './ops';
import { resolveParts } from './resolve';
import { TEMPLATES } from './templates';

export function sceneSummary(doc: AssetDoc, selection: string[]) {
  const t = doc.template ? TEMPLATES[doc.template.id] : undefined;
  return {
    asset: { id: doc.assetId, name: doc.name, category: doc.category },
    templateParams: t ? t.params.map(p => ({ key: p.key, label: p.label, min: p.min, max: p.max, value: doc.template!.params[p.key] ?? t.defaults[p.key] })) : [],
    parts: resolveParts(doc).map(p => ({ id: p.id, name: p.name, role: p.role, material: p.material, hidden: !!p.hidden, t: p.transform.t, s: p.transform.s })),
    materials: Object.values(doc.materials).map(m => ({ id: m.id, name: m.name, color: m.color, roughness: m.roughness, metalness: m.metalness, texture: m.texture })),
    selection,
  };
}

export const SYSTEM_PROMPT = `You edit 3D game assets for the Ramen Time engine by emitting JSON edit operations. You never write code.
Reply with ONLY a JSON object: {"explanation": string, "ops": Op[]}.
Op forms:
 {"op":"set","path":["template","params",KEY],"value":NUMBER}            (stay within min..max)
 {"op":"set","path":["materials",MATERIAL_ID,"color"],"value":[r,g,b]}  (0..1 each)
 {"op":"set","path":["materials",MATERIAL_ID,"roughness"|"metalness"],"value":NUMBER}
 {"op":"set","path":["overrides",PART_ID,"material"],"value":MATERIAL_ID}
 {"op":"set","path":["overrides",PART_ID,"hidden"],"value":true}
 {"op":"set","path":["overrides",PART_ID,"transform","t"|"r"|"s"],"value":[x,y,z]}  (r in degrees; Y up, front +Z)
 {"op":"addMaterial","material":{"id":ID,"name":NAME,"color":[r,g,b],"roughness":N,"metalness":N,"texture":"flat"}}
Prefer template params over raw transforms. Change only what the request asks. If the request cannot be done with these ops, return no ops and say why in explanation.`;

export function userPrompt(doc: AssetDoc, selection: string[], request: string) {
  return `Asset state:\n${JSON.stringify(sceneSummary(doc, selection))}\n\nRequest: ${request}`;
}

const ALLOWED_ROOTS = new Set(['template', 'materials', 'overrides']);
/** Parse and structurally screen a provider response (applyOps validates values). */
export function parseProviderOps(text: string): { ops: Op[]; explanation: string } {
  const m = text.match(/\{[\s\S]*\}/); if (!m) throw new Error('Provider returned no JSON');
  const j = JSON.parse(m[0]);
  if (!Array.isArray(j.ops)) throw new Error('Provider JSON has no ops array');
  if (j.ops.length > 64) throw new Error('Too many ops from provider');
  const ops: Op[] = [];
  for (const o of j.ops) {
    if (o?.op === 'set' && Array.isArray(o.path) && ALLOWED_ROOTS.has(o.path[0]) && o.path.every((s: unknown) => typeof s === 'string' || typeof s === 'number')) ops.push({ op: 'set', path: o.path, value: o.value });
    else if (o?.op === 'addMaterial' && o.material && typeof o.material.id === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(o.material.id)) ops.push({ op: 'addMaterial', material: { texture: 'flat', roughness: 0.85, metalness: 0, ...o.material, name: String(o.material.name ?? o.material.id).slice(0, 80) } });
    else throw new Error(`Provider op rejected: ${JSON.stringify(o).slice(0, 120)}`);
  }
  return { ops, explanation: String(j.explanation ?? '').slice(0, 2000) };
}

/** Machine-readable JSON Schema tool definitions for external AI agents (Gemini / OpenAI / MCP). */
export const AGENT_TOOL_SCHEMAS = [
  { name: 'ramen_forge_catalog', description: 'List all procedural templates, parameters, materials, presets, and engine budgets.', parameters: { type: 'object', properties: {} } },
  { name: 'ramen_forge_list', description: 'List all assets in a Ramen Forge project with versions, vertex counts, clips, and revisions.', parameters: { type: 'object', properties: { project: { type: 'string' } } } },
  { name: 'ramen_forge_inspect', description: 'Inspect an asset or template: params, materials, part vertex breakdown, bounds, issues, and animation clips.', parameters: { type: 'object', properties: { target: { type: 'string' }, project: { type: 'string' } }, required: ['target'] } },
  { name: 'ramen_forge_create', description: 'Atomically create, validate (static + animated), and save a new asset from a template/preset.', parameters: { type: 'object', properties: { assetId: { type: 'string' }, template: { type: 'string' }, preset: { type: 'string' }, name: { type: 'string' }, group: { type: 'string' }, params: { type: 'object' }, materials: { type: 'object' }, clips: { type: 'boolean' }, project: { type: 'string' } }, required: ['assetId', 'template'] } },
  { name: 'ramen_forge_edit', description: 'Apply validated invertible Ops to an existing asset in place, preflight-validating static & animated poses before saving a new immutable revision.', parameters: { type: 'object', properties: { assetId: { type: 'string' }, ops: { type: 'array', items: { type: 'object' } }, label: { type: 'string' }, dryRun: { type: 'boolean' }, project: { type: 'string' } }, required: ['assetId', 'ops'] } },
  { name: 'ramen_forge_render', description: 'Render a headless 4-angle visual QA PNG turnaround (no Electron/GPU required) of any asset, template, or animation frame.', parameters: { type: 'object', properties: { target: { type: 'string' }, out: { type: 'string' }, size: { type: 'number' }, clip: { type: 'string' }, t: { type: 'number' }, project: { type: 'string' } }, required: ['target', 'out'] } },
  { name: 'ramen_forge_validate', description: 'Run full static + animated mesh validation, topology invariance, and budget checks on one or all project assets.', parameters: { type: 'object', properties: { target: { type: 'string' }, project: { type: 'string' } } } },
  { name: 'ramen_forge_uplift', description: 'Run an unattended batch uplift across an entire project with atomic preflight validation and optional C++ package export.', parameters: { type: 'object', properties: { project: { type: 'string' }, ensureBowl: { type: 'boolean' }, includeNpcs: { type: 'boolean' }, exportDir: { type: 'string' }, dryRun: { type: 'boolean' } } } },
] as const;
