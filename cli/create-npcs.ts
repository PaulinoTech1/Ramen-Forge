// Create the full 25-NPC suite in a Forge project (idempotent; preserves existing assets).
// Usage: npm run create-npcs -- [project-root]
import * as path from 'node:path';
import { Project } from '../node/project';
import { populateNpcSuite } from '../node/npcSuite';

const root = path.resolve(process.argv[2] ?? 'projects/ramen-time-assets');
const res = populateNpcSuite(Project.open(root));
console.log(JSON.stringify({ root, createdCount: res.created.length, preservedCount: res.preserved.length, avgVertices: res.created.length ? Math.round(res.totalVerts / res.created.length) : 0, created: res.created }, null, 2));
