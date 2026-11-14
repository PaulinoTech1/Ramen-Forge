// Explicit destination required. Re-running preserves every existing asset.
import { Project } from '../node/project';
import { populateRoster } from '../node/roster';
const root = process.argv[2];
if (!root) throw new Error('Usage: npx tsx cli/create-roster.ts <existing-project-root>');
console.log(JSON.stringify(populateRoster(Project.open(root)), null, 2));
