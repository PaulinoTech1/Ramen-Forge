// AI-Agent-First CLI for Ramen Forge (structured JSON output, atomic validation,
// zero-Electron headless 3D visual QA rendering, batch uplift & NPC creation).
//
// Usage:
//   npm run agent -- catalog
//   npm run agent -- list [--project DIR]
//   npm run agent -- inspect <assetId|template> [--project DIR]
//   npm run agent -- create <assetId> --template <id> [--preset <id>] [--name <str>] [--group <str>] [--params JSON] [--materials JSON] [--clips] [--project DIR]
//   npm run agent -- edit <assetId> --ops JSON [--label <str>] [--dry-run] [--project DIR]
//   npm run agent -- prompt <assetId> "<instruction>" [--apply] [--project DIR]
//   npm run agent -- render <assetId|template> --out <file.png> [--size 320] [--clip <id>] [--t 0] [--project DIR]
//   npm run agent -- validate <assetId|--all> [--project DIR]
//   npm run agent -- uplift [--project DIR] [--ensure-bowl] [--include-npcs] [--export DIR] [--dry-run]
import * as path from 'node:path';
import type { AssetDoc } from '../core/doc';
import { compile, DEFAULT_SETTINGS, validMeshLike } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { applyOps, validateDoc, type Op } from '../core/ops';
import { defaultPlayerClips, sampleClip, supportsPoses } from '../core/anim';
import { defaultBossClips } from '../core/bossAnim';
import { frameTimes } from '../core/animExport';
import { interpret } from '../core/nl';
import { BUDGETS, ENGINE, TEXTURE_SLOTS } from '../core/engineContract';
import { TEMPLATES } from '../core/templates';
import { Project } from '../node/project';
import { upliftProject } from '../node/uplift';
import { populateNpcSuite } from '../node/npcSuite';
import { DEFAULT_TURNAROUND_VIEWS, renderTurnaroundPng } from '../node/headlessRender';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const has = (n: string) => args.includes(n);
const projectRoot = path.resolve(flag('--project') ?? 'projects/ramen-time-assets');

function out(obj: unknown, exitCode = 0) {
  console.log(JSON.stringify(obj, null, 2));
  process.exit(exitCode);
}

function loadTarget(spec: string, proj?: Project): AssetDoc {
  if (proj && proj.exists(spec)) return proj.readWorking(spec);
  if (TEMPLATES[spec]) return docFromTemplate(spec);
  const [tplId, presetId] = spec.split('.');
  if (TEMPLATES[tplId] && presetId) return docFromTemplate(tplId, presetId, presetId, {}, presetId);
  throw new Error(`Unknown asset or template '${spec}' in ${projectRoot}`);
}

function validateFull(doc: AssetDoc) {
  const docIssues = validateDoc(doc);
  const r = compile(doc, DEFAULT_SETTINGS);
  const invalidParts = r.parts.filter(p => !validMeshLike(p.vertices)).map(p => p.partIds.join(','));
  let posesChecked = 0;
  const clipErrors: string[] = [];
  for (const c of doc.animations ?? []) {
    const shapes = new Set<string>();
    for (const t of frameTimes(c)) {
      const pr = compile(doc, DEFAULT_SETTINGS, { pose: sampleClip(c, t) });
      if (!pr.ok) clipErrors.push(`${c.id}@${t.toFixed(2)}s: compile failed`);
      shapes.add(JSON.stringify(pr.parts.map(pt => pt.vertices.length)));
      if (pr.parts.some(pt => !validMeshLike(pt.vertices))) clipErrors.push(`${c.id}@${t.toFixed(2)}s: invalid mesh`);
      posesChecked++;
    }
    if (shapes.size > 1) clipErrors.push(`${c.id}: topology changed across frames`);
  }
  const ok = docIssues.length === 0 && r.ok && invalidParts.length === 0 && clipErrors.length === 0;
  return {
    assetId: doc.assetId,
    ok,
    vertices: r.stats.engineVertices,
    targetVertices: r.stats.budget.targetVertices,
    hardVertices: r.stats.budget.hardVertices,
    parts: r.stats.parts,
    posesChecked,
    litHash: r.litHash,
    docIssues,
    compileIssues: r.issues,
    invalidParts,
    clipErrors,
  };
}

function main() {
  const [cmd, target] = args;

  if (cmd === 'catalog') {
    out({
      engine: { scratchVertices: ENGINE.scratchVertices, staticCacheVertexLimit: ENGINE.staticCacheVertexLimit, textures: Object.keys(TEXTURE_SLOTS) },
      budgets: BUDGETS,
      templates: Object.values(TEMPLATES).filter(t => !t.hidden).map(t => ({
        id: t.id, version: t.version, name: t.name, category: t.category, description: t.description,
        defaults: t.defaults,
        params: t.params.map(p => ({ key: p.key, label: p.label, min: p.min, max: p.max, step: p.step, options: p.options, group: p.group })),
        materials: Object.keys(t.materials()),
        presets: (t.presets ?? []).map(pr => ({ id: pr.id, name: pr.name, description: pr.description })),
      })),
    });
  }

  if (cmd === 'list') {
    const proj = Project.open(projectRoot);
    const items = proj.listAssets().map(a => {
      const doc = proj.readWorking(a.assetId);
      const r = compile(doc, DEFAULT_SETTINGS);
      return {
        assetId: a.assetId, name: doc.name, group: doc.group ?? null, category: doc.category,
        template: doc.template?.id ?? 'custom', version: doc.template?.version ?? null,
        vertices: r.stats.engineVertices, targetVertices: r.stats.budget.targetVertices, hardVertices: r.stats.budget.hardVertices,
        parts: r.stats.parts, clips: (doc.animations ?? []).length, revisions: proj.revisions(a.assetId).length, ok: r.ok,
      };
    });
    out({ projectRoot, count: items.length, assets: items });
  }

  if (cmd === 'inspect') {
    if (!target) throw new Error('Usage: agent inspect <assetId|template>');
    const proj = Project.open(projectRoot);
    const doc = loadTarget(target, proj);
    const r = compile(doc, DEFAULT_SETTINGS);
    const partBreakdown = r.parts
      .map(pt => ({ ids: pt.partIds, material: pt.materialId, vertices: pt.vertices.length / ENGINE.meshVertexFloats, triangles: pt.vertices.length / (ENGINE.meshVertexFloats * 3) }))
      .sort((a, b) => b.vertices - a.vertices);
    out({
      assetId: doc.assetId, name: doc.name, category: doc.category, group: doc.group ?? null,
      template: doc.template ?? null,
      materials: doc.materials,
      clips: (doc.animations ?? []).map(c => ({ id: c.id, name: c.name, duration: c.duration, loop: c.loop, keys: c.keys.length })),
      stats: { ...r.stats, ok: r.ok, litHash: r.litHash },
      issues: r.issues,
      partBreakdown,
    });
  }

  if (cmd === 'create') {
    if (!target) throw new Error('Usage: agent create <assetId> --template <id> [--preset <id>] [--params JSON] [--materials JSON] [--clips]');
    const tplId = flag('--template');
    if (!tplId || !TEMPLATES[tplId]) throw new Error(`Missing or unknown --template '${tplId}'`);
    const proj = Project.open(projectRoot);
    if (proj.exists(target)) throw new Error(`Asset '${target}' already exists; use 'agent edit' to modify in place.`);
    const paramsOverride = flag('--params') ? JSON.parse(flag('--params')!) : {};
    const doc = docFromTemplate(tplId, target, flag('--name') ?? target, paramsOverride, flag('--preset'));
    if (flag('--group')) doc.group = flag('--group');
    if (flag('--materials')) {
      const matPatch = JSON.parse(flag('--materials')!) as Record<string, Partial<AssetDoc['materials'][string]>>;
      for (const [k, v] of Object.entries(matPatch)) {
        if (doc.materials[k]) doc.materials[k] = { ...doc.materials[k], ...v, id: k };
      }
    }
    if (has('--clips') && supportsPoses(doc)) {
      doc.animations = tplId === 'golden_chicken' ? defaultBossClips(Math.round(Number(doc.template?.params.phase ?? 1))) : defaultPlayerClips();
    }
    const val = validateFull(doc);
    if (!val.ok) out({ error: 'Preflight validation failed', validation: val }, 1);
    proj.save(doc, `Agent created ${doc.name} (${tplId})`, 'ai');
    out({ created: doc.assetId, revision: proj.revisions(doc.assetId).length, validation: val });
  }

  if (cmd === 'edit') {
    if (!target || !flag('--ops')) throw new Error('Usage: agent edit <assetId> --ops JSON [--label <str>] [--dry-run]');
    const proj = Project.open(projectRoot);
    const before = proj.readWorking(target);
    const beforeVerts = compile(before, DEFAULT_SETTINGS).stats.engineVertices;
    const ops = JSON.parse(flag('--ops')!) as Op[];
    const applied = applyOps(before, ops);
    const val = validateFull(applied.doc);
    if (!val.ok) out({ error: 'Edit rejected by preflight validation', diff: applied.diff, validation: val }, 1);
    const dryRun = has('--dry-run');
    if (!dryRun) proj.save(applied.doc, flag('--label') ?? `Agent edit (${applied.diff.length} change(s))`, 'ai');
    out({
      assetId: target, dryRun, diff: applied.diff,
      verticesBefore: beforeVerts, verticesAfter: val.vertices,
      revision: proj.revisions(target).length, validation: val,
    });
  }

  if (cmd === 'prompt') {
    const instruction = args[2];
    if (!target || !instruction) throw new Error('Usage: agent prompt <assetId> "<instruction>" [--apply]');
    const proj = Project.open(projectRoot);
    const before = proj.readWorking(target);
    const plan = interpret(instruction, before);
    if (!plan.ops.length) out({ assetId: target, understood: false, notes: plan.notes, unhandled: plan.unhandled, ops: [] }, 0);
    const applied = applyOps(before, plan.ops);
    const val = validateFull(applied.doc);
    if (!val.ok) out({ error: 'Prompt edit failed validation', notes: plan.notes, unhandled: plan.unhandled, validation: val }, 1);
    const doApply = has('--apply');
    if (doApply) proj.save(applied.doc, `Agent prompt: ${instruction}`, 'ai');
    out({ assetId: target, applied: doApply, notes: plan.notes, unhandled: plan.unhandled, diff: applied.diff, validation: val });
  }

  if (cmd === 'render') {
    if (!target) throw new Error('Usage: agent render <assetId|template> --out <file.png> [--size 320] [--clip <id>] [--t 0]');
    const outPath = flag('--out') ?? path.join(projectRoot, 'renders', `${target}.png`);
    const size = Math.max(64, Math.min(1024, Number(flag('--size') ?? 320)));
    const proj = Project.open(projectRoot);
    const doc = loadTarget(target, proj);
    let pose = undefined;
    if (flag('--clip')) {
      const c = (doc.animations ?? []).find(x => x.id === flag('--clip'));
      if (!c) throw new Error(`Clip '${flag('--clip')}' not found on '${target}'`);
      pose = sampleClip(c, Number(flag('--t') ?? 0));
    }
    const r = compile(doc, DEFAULT_SETTINGS, pose ? { pose } : undefined);
    const img = renderTurnaroundPng(r, outPath, DEFAULT_TURNAROUND_VIEWS, size);
    out({ assetId: doc.assetId, vertices: r.stats.engineVertices, parts: r.stats.parts, ...img });
  }

  if (cmd === 'validate') {
    const proj = Project.open(projectRoot);
    if (!target || target === '--all') {
      const results = proj.listAssets().map(a => validateFull(proj.readWorking(a.assetId)));
      const failed = results.filter(r => !r.ok);
      out({ projectRoot, total: results.length, passed: results.length - failed.length, failed: failed.length, results }, failed.length ? 1 : 0);
    } else {
      const res = validateFull(loadTarget(target, proj));
      out(res, res.ok ? 0 : 1);
    }
  }

  if (cmd === 'uplift') {
    const proj = Project.open(projectRoot);
    const npcRes = has('--include-npcs') ? populateNpcSuite(proj) : undefined;
    const report = upliftProject(proj, {
      dryRun: has('--dry-run'),
      ensureRamenBowl: has('--ensure-bowl'),
      exportOutDir: flag('--export'),
      engineDir: flag('--engine'),
    });
    out({ report, npcSuite: npcRes });
  }

  out({
    usage: 'npm run agent -- <catalog|list|inspect|create|edit|prompt|render|validate|uplift> [args]',
    commands: ['catalog', 'list', 'inspect', 'create', 'edit', 'prompt', 'render', 'validate', 'uplift'],
  }, 1);
}

try {
  main();
} catch (err: any) {
  console.error(JSON.stringify({ error: err?.message ?? String(err) }, null, 2));
  process.exit(1);
}
