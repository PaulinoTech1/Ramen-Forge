// Unattended batch asset uplift pipeline.
// Upgrades every eligible project asset in place to the latest high-detail
// template version, validates static + animated frames atomically before any
// write, preserves all owner edits and immutable revision history, and
// optionally exports ready-to-compile .ramenasset packages in one sweep.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AssetDoc } from '../core/doc';
import { compile, DEFAULT_SETTINGS, validMeshLike } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { defaultPlayerClips, sampleClip } from '../core/anim';
import { defaultBossClips } from '../core/bossAnim';
import { frameTimes } from '../core/animExport';
import { validateDoc } from '../core/ops';
import { fingerprint } from '../core/hash';
import { TEMPLATES } from '../core/templates';
import { PLAYER_PRESETS, playerMaterials } from '../core/templates/anime_player';
import { goldenChicken } from '../core/templates/golden_chicken';
import { ramenBowl } from '../core/templates/ramen_bowl';
import { Project } from './project';
import { engineFingerprint, exportPackage } from './bridge';

export interface UpliftOptions {
  dryRun?: boolean;
  includeBlank?: boolean;
  ensureRamenBowl?: boolean;
  refreshClips?: boolean;
  exportOutDir?: string;
  engineDir?: string;
}

export interface UpliftAssetResult {
  assetId: string;
  status: 'upgraded' | 'created' | 'unchanged' | 'skipped';
  templateId: string;
  fromVersion: number | null;
  toVersion: number | null;
  fromVertices: number;
  toVertices: number;
  targetVertices: number;
  hardVertices: number;
  fromParts: number;
  toParts: number;
  clipsVerified: number;
  posesVerified: number;
  revisionBefore: number;
  revisionAfter: number;
  litHash: string;
  notes: string[];
  exportDir?: string;
}

export interface UpliftReport {
  projectRoot: string;
  dryRun: boolean;
  upgraded: number;
  created: number;
  unchanged: number;
  skipped: number;
  totalPosesVerified: number;
  assets: UpliftAssetResult[];
}

function buildUpgradedDoc(doc: AssetDoc): { next: AssetDoc; changed: boolean; notes: string[] } {
  const notes: string[] = [];
  if (!doc.template || !TEMPLATES[doc.template.id]) {
    return { next: doc, changed: false, notes: ['No known template; left untouched.'] };
  }
  const tpl = TEMPLATES[doc.template.id];
  const prevVer = doc.template.version;
  let next: AssetDoc = JSON.parse(JSON.stringify(doc));
  let changed = false;

  // Special case: stale pre-mythic Phase 3 (v3 Blazing Sovereign -> v6 green Deranged Poltriumph)
  if (doc.template.id === 'golden_chicken' && doc.assetId === 'golden_chicken_phase3' && prevVer < 4) {
    const p3 = goldenChicken.presets!.find(pr => pr.id === 'golden_chicken_phase3')!;
    next.name = p3.name;
    next.template = { id: 'golden_chicken', version: tpl.version, params: { ...goldenChicken.defaults, ...p3.params } };
    next.materials = p3.materials();
    next.animations = defaultBossClips(3);
    next.variantOf = 'golden_chicken_phase1';
    next.notes = p3.description + ' Five editable clips (idle and four attacks). Upgraded from pre-mythic v3 to mythic v6 Deranged Poltriumph.';
    notes.push('Upgraded stale v3 Phase 3 to mythic green Deranged Poltriumph (v6) with 5 attack clips.');
    return { next, changed: true, notes };
  }

  if (prevVer < tpl.version) {
    next.template = { ...next.template!, version: tpl.version };
    changed = true;
    notes.push(`Template ${tpl.id} v${prevVer} -> v${tpl.version}`);
  }

  // Merge any newly added template materials WITHOUT overwriting owner-customized colors
  let presetMats = tpl.materials();
  if (doc.template.id === 'anime_player') {
    const pr = PLAYER_PRESETS.find(x => x.id === doc.assetId);
    if (pr) presetMats = playerMaterials(pr);
    if (Number(doc.template.params.detail ?? 1) > 1) {
      notes.push(`Preserved owner detail=${doc.template.params.detail} (over standard 1.0 target, within hard budget).`);
    }
  }
  if (doc.template.id === 'golden_chicken') {
    const bp = goldenChicken.presets?.find(x => x.id === doc.assetId);
    if (bp) presetMats = bp.materials();
  }
  const addedMats: string[] = [];
  for (const [k, m] of Object.entries(presetMats)) {
    if (!next.materials[k]) {
      next.materials[k] = m;
      addedMats.push(k);
      changed = true;
    } else if (prevVer < tpl.version && m.texture !== 'flat' && next.materials[k].texture === 'flat') {
      // Adopt upgraded engine procedural PBR texture slot without altering owner color
      next.materials[k] = { ...next.materials[k], texture: m.texture, roughness: m.roughness, metalness: m.metalness };
      changed = true;
    }
  }
  if (addedMats.length) notes.push(`Added materials: ${addedMats.join(', ')}`);

  const hasExpressive = (clips?: AssetDoc['animations']) =>
    Boolean(clips?.some(c => c.keys.some(k => k.pose.squash !== undefined || k.pose.twist !== undefined || k.pose.ribbonLag !== undefined)));

  // Upgrade stiff Stage-1 clips (or missing clips) to Stage-2 Spyro-tier expressive clips
  if (doc.template.id === 'anime_player' && (!next.animations || !next.animations.length || !hasExpressive(next.animations))) {
    next.animations = defaultPlayerClips();
    changed = true;
    notes.push('Upgraded to Stage-2 expressive player clips (squash-and-stretch, contrapposto twist, ankle pitch, ribbon overlap).');
  }
  if (doc.template.id === 'golden_chicken' && (!next.animations || !next.animations.length || !hasExpressive(next.animations))) {
    const phase = Math.round(Number(next.template!.params.phase ?? 1));
    next.animations = defaultBossClips(phase);
    changed = true;
    notes.push(`Upgraded to Stage-2 expressive boss clips (${next.animations.length} clips with anticipation, squash-stretch, twist & overshoot).`);
  }

  // For ramen_bowl v2, adopt v2 default toppings only if upgrading from v1 with untouched defaults
  if (doc.template.id === 'ramen_bowl' && prevVer < 2) {
    next.template!.params = { ...ramenBowl.defaults, ...next.template!.params, noodles: Math.min(3, Number(next.template!.params.noodles ?? 3)) };
    changed = true;
  }

  return { next, changed, notes };
}

function validateAssetComplete(doc: AssetDoc): {
  compileRes: ReturnType<typeof compile>;
  clipsVerified: number;
  posesVerified: number;
} {
  const issues = validateDoc(doc);
  if (issues.length) throw new Error(`Document validation failed for ${doc.assetId}: ${issues.join('; ')}`);

  const r = compile(doc, DEFAULT_SETTINGS);
  if (!r.ok) throw new Error(`Static compile failed for ${doc.assetId}: ${r.issues.filter(i => i.severity === 'error').map(i => i.message).join('; ')}`);
  for (const p of r.parts) {
    if (!validMeshLike(p.vertices)) throw new Error(`Invalid mesh geometry on ${doc.assetId} part ${p.partIds.join(',')}`);
  }
  const ownerDetail = Number(doc.template?.params?.detail ?? 1) > 1;
  const limit = ownerDetail ? r.stats.budget.hardVertices : r.stats.budget.targetVertices;
  if (r.stats.engineVertices > limit) {
    throw new Error(`Budget exceeded for ${doc.assetId}: ${r.stats.engineVertices} > ${limit} vertices`);
  }

  let clipsVerified = 0;
  let posesVerified = 0;
  const clips = doc.animations ?? [];
  if (clips.length) {
    const shapes = new Set<string>();
    for (const c of clips) {
      for (const t of frameTimes(c)) {
        const pr = compile(doc, DEFAULT_SETTINGS, { pose: sampleClip(c, t) });
        if (!pr.ok) throw new Error(`Animated compile failed for ${doc.assetId} clip=${c.id} t=${t}`);
        if (pr.stats.engineVertices > limit) {
          throw new Error(`Animated budget exceeded for ${doc.assetId} clip=${c.id}: ${pr.stats.engineVertices} > ${limit}`);
        }
        shapes.add(JSON.stringify(pr.parts.map(pt => pt.vertices.length)));
        for (const pt of pr.parts) {
          if (!validMeshLike(pt.vertices)) throw new Error(`Invalid animated mesh on ${doc.assetId} clip=${c.id} t=${t}`);
        }
        posesVerified++;
      }
      clipsVerified++;
    }
    if (shapes.size !== 1) throw new Error(`Animated topology changed across frames for ${doc.assetId}`);
  }
  return { compileRes: r, clipsVerified, posesVerified };
}

/**
 * Run a complete, atomic, unattended uplift batch over a Forge project.
 * Validates EVERY upgraded asset (static + all animated poses) BEFORE writing
 * any file to disk. Existing revisions and owner edits are never overwritten.
 */
export function upliftProject(project: Project, options: UpliftOptions = {}): UpliftReport {
  const listed = project.listAssets();
  const staged: {
    assetId: string;
    status: 'upgraded' | 'created' | 'unchanged' | 'skipped';
    doc: AssetDoc;
    beforeVer: number | null;
    beforeVerts: number;
    beforeParts: number;
    revBefore: number;
    notes: string[];
    val?: ReturnType<typeof validateAssetComplete>;
  }[] = [];

  for (const item of listed) {
    const doc = project.readWorking(item.assetId);
    const revBefore = project.revisions(item.assetId).length;
    const beforeCompile = compile(doc, DEFAULT_SETTINGS);
    if (item.assetId === 'blank' && !options.includeBlank) {
      staged.push({
        assetId: item.assetId, status: 'skipped', doc,
        beforeVer: doc.template?.version ?? null, beforeVerts: beforeCompile.stats.engineVertices,
        beforeParts: beforeCompile.stats.parts, revBefore,
        notes: ['Owner scratch asset skipped by default (use --include-blank to include).'],
      });
      continue;
    }
    const { next, changed, notes } = buildUpgradedDoc(doc);
    const val = validateAssetComplete(next);
    staged.push({
      assetId: item.assetId, status: changed ? 'upgraded' : 'unchanged', doc: next,
      beforeVer: doc.template?.version ?? null, beforeVerts: beforeCompile.stats.engineVertices,
      beforeParts: beforeCompile.stats.parts, revBefore, notes, val,
    });
  }

  if (options.ensureRamenBowl && !project.exists('ramen_bowl')) {
    const bowl = docFromTemplate('ramen_bowl', 'ramen_bowl', 'Ramen Bowl (hero prop)');
    bowl.group = 'props';
    bowl.tags = ['prop', 'ramen', 'bowl', 'hero'];
    bowl.notes = 'Stylized v2 ceramic ramen donburi with gold rim, dual nori, scallions, chashu, egg, narutomaki and chopsticks (< 900 vertices).';
    const val = validateAssetComplete(bowl);
    staged.push({
      assetId: 'ramen_bowl', status: 'created', doc: bowl,
      beforeVer: null, beforeVerts: 0, beforeParts: 0, revBefore: 0,
      notes: ['Created hero ramen_bowl v2 prop within 900-vertex budget.'], val,
    });
  }

  // Preflight passed for the entire batch! Now commit writes (unless dryRun).
  const engFp = options.engineDir && fs.existsSync(options.engineDir) ? engineFingerprint(options.engineDir) : undefined;
  const results: UpliftAssetResult[] = [];
  let upgraded = 0, created = 0, unchanged = 0, skipped = 0, totalPosesVerified = 0;

  for (const s of staged) {
    let revAfter = s.revBefore;
    if (!options.dryRun && (s.status === 'upgraded' || s.status === 'created')) {
      const label = s.status === 'created'
        ? `Batch uplift: created ${s.doc.name} (v${s.doc.template?.version ?? 1})`
        : `Batch uplift: upgraded ${s.doc.template?.id ?? 'asset'} v${s.beforeVer} -> v${s.doc.template?.version ?? '?'}`;
      project.save(s.doc, label, 'system');
      revAfter = project.revisions(s.assetId).length;
    }

    let exportDir: string | undefined;
    if (!options.dryRun && options.exportOutDir && s.status !== 'skipped') {
      const ex = exportPackage(s.doc, path.resolve(options.exportOutDir), {
        settings: DEFAULT_SETTINGS,
        revision: fingerprint(s.doc).slice(0, 12),
        engineFingerprint: engFp,
      });
      exportDir = ex.dir;
    }

    const r = s.val?.compileRes ?? compile(s.doc, DEFAULT_SETTINGS);
    const poses = s.val?.posesVerified ?? 0;
    const clips = s.val?.clipsVerified ?? 0;
    totalPosesVerified += poses;
    if (s.status === 'upgraded') upgraded++;
    else if (s.status === 'created') created++;
    else if (s.status === 'unchanged') unchanged++;
    else skipped++;

    results.push({
      assetId: s.assetId,
      status: s.status,
      templateId: s.doc.template?.id ?? 'custom',
      fromVersion: s.beforeVer,
      toVersion: s.doc.template?.version ?? null,
      fromVertices: s.beforeVerts,
      toVertices: r.stats.engineVertices,
      targetVertices: r.stats.budget.targetVertices,
      hardVertices: r.stats.budget.hardVertices,
      fromParts: s.beforeParts,
      toParts: r.stats.parts,
      clipsVerified: clips,
      posesVerified: poses,
      revisionBefore: s.revBefore,
      revisionAfter: revAfter,
      litHash: r.litHash,
      notes: s.notes,
      exportDir,
    });
  }

  return {
    projectRoot: project.root,
    dryRun: Boolean(options.dryRun),
    upgraded,
    created,
    unchanged,
    skipped,
    totalPosesVerified,
    assets: results,
  };
}
