// Ramen Forge headless CLI.
//   forge contract [--engine DIR]
//   forge export <template|asset.json> [--out DIR] [--engine DIR] [--lod F] [--merge] [--no-verify]
//   forge report <template|asset.json> [--lod F]
import * as fs from 'node:fs';
import * as path from 'node:path';
import { docFromTemplate } from '../core/create';
import { compile, DEFAULT_SETTINGS } from '../core/compile';
import type { AssetDoc } from '../core/doc';
import { TEMPLATES } from '../core/templates';
import { engineFingerprint, exportPackage, probeContract, verifyAgainstEngine } from '../node/bridge';
import { fingerprint } from '../core/hash';

import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const has = (n: string) => args.includes(n);
const engine = path.resolve(flag('--engine') ?? process.env.RAMEN_ENGINE ?? path.join(ROOT, 'engine-ref'));

function loadDoc(spec: string): AssetDoc {
  if (TEMPLATES[spec]) return docFromTemplate(spec);
  return JSON.parse(fs.readFileSync(spec, 'utf8'));
}

async function main() {
  const [cmd, target] = args;
  if (cmd === 'contract') {
    const r = await probeContract(engine, path.join(ROOT, '.forge-build', 'contract'));
    console.log(JSON.stringify({ ok: r.ok, engineFingerprint: r.engineFingerprint, values: r.values, mismatches: r.mismatches }, null, 1));
    if (!r.ok && r.raw) console.error(r.raw.stdout, r.raw.stderr);
    process.exit(r.ok ? 0 : 1);
  }
  if (cmd === 'report' || cmd === 'export') {
    const doc = loadDoc(target);
    const settings = { ...DEFAULT_SETTINGS, lodFactor: Number(flag('--lod') ?? 1), mergeByMaterial: has('--merge') };
    const r = compile(doc, settings);
    const s = r.stats;
    console.log(`${doc.assetId}: ${s.parts} parts, ${s.triangles} tris, ${s.engineVertices} engine vertices (${s.sourceVertices} source), ${(s.gpuBytes / 1024).toFixed(1)} KiB GPU, path=${s.drawPath}, budget ${s.budget.targetVertices}`);
    for (const i of r.issues) console.log(`  [${i.severity}] ${i.code}${i.part ? ` (${i.part})` : ''}: ${i.message}`);
    if (cmd === 'report') process.exit(r.ok ? 0 : 1);
    const out = path.resolve(flag('--out') ?? path.join(ROOT, 'out'));
    const ex = exportPackage(doc, out, { settings, revision: fingerprint(doc).slice(0, 12), engineFingerprint: fs.existsSync(engine) ? engineFingerprint(engine) : undefined });
    console.log(`exported ${ex.dir}`); for (const w of ex.warnings) console.log('  [warning] ' + w);
    if (has('--no-verify')) return;
    const v = await verifyAgainstEngine(ex.dir, engine);
    for (const l of v.summary) console.log('  ' + l);
    if (!v.verified) { console.log(fs.readFileSync(path.join(ex.dir, 'verification.log'), 'utf8').slice(0, 6000)); process.exit(1); }
    console.log('VERIFIED');
    return;
  }
  console.log('usage: forge contract | report <template|asset.json> | export <template|asset.json> [--engine DIR] [--out DIR] [--lod F] [--merge] [--no-verify]');
  console.log('templates: ' + Object.keys(TEMPLATES).join(', '));
}
main().catch(e => { console.error(e?.compile ? e.compile.issues : e); process.exit(1); });
