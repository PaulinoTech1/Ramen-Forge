// Unattended batch uplift CLI.
// Usage:
//   npm run uplift -- <project-root> [--dry-run] [--ensure-bowl] [--include-blank] [--export <dir>] [--json]
import * as path from 'node:path';
import { Project } from '../node/project';
import { upliftProject } from '../node/uplift';

const args = process.argv.slice(2);
const positional = args.filter(a => !a.startsWith('--'));
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const has = (name: string) => args.includes(name);

const root = positional[0] ?? 'projects/ramen-time-assets';
const project = Project.open(path.resolve(root));
const report = upliftProject(project, {
  dryRun: has('--dry-run'),
  includeBlank: has('--include-blank'),
  ensureRamenBowl: has('--ensure-bowl'),
  exportOutDir: flag('--export'),
  engineDir: flag('--engine'),
});

if (has('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Ramen Forge Batch Uplift (${report.dryRun ? 'DRY RUN' : 'APPLIED'}) — ${report.projectRoot}`);
  console.log(`Upgraded: ${report.upgraded} | Created: ${report.created} | Unchanged: ${report.unchanged} | Skipped: ${report.skipped} | Animated poses verified: ${report.totalPosesVerified}`);
  console.log('');
  for (const a of report.assets) {
    const ver = `${a.fromVersion ?? '-'}->${a.toVersion ?? '-'}`;
    const verts = `${a.fromVertices}->${a.toVertices}/${a.targetVertices}v`;
    const rev = `rev ${a.revisionBefore}->${a.revisionAfter}`;
    console.log(`  [${a.status.toUpperCase().padEnd(9)}] ${a.assetId.padEnd(23)} ${a.templateId.padEnd(15)} v${ver.padEnd(5)} ${verts.padEnd(18)} ${a.toParts}p  ${a.posesVerified} poses  ${rev}`);
  }
}
