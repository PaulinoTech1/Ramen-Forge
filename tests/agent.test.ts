import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { compile, DEFAULT_SETTINGS } from '../core/compile';
import { docFromTemplate } from '../core/create';
import { renderTurnaroundPng } from '../node/headlessRender';
import { Project } from '../node/project';

const runAgent = (args: string[]) =>
  JSON.parse(execFileSync('npx', ['tsx', 'cli/agent.ts', ...args], { encoding: 'utf8' }));

describe('AI-agent tooling and headless 3D renderer', () => {
  it('renders a valid non-blank 4-view PNG turnaround in pure TypeScript with zero Electron/GPU', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-render-'));
    try {
      const outPng = path.join(tmp, 'bowl.png');
      const r = compile(docFromTemplate('ramen_bowl'), DEFAULT_SETTINGS);
      const res = renderTurnaroundPng(r, outPng, undefined, 160);
      expect(res.width).toBe(320);
      expect(res.height).toBe(320);
      expect(res.bytes).toBeGreaterThan(2000);
      const buf = fs.readFileSync(outPng);
      // Verify PNG magic signature
      expect(Array.from(buf.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('agent CLI supports catalog discovery, atomic create, validated edit, render, and validate', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-agent-'));
    try {
      Project.create(tmp, 'Agent Test Project');

      const cat = runAgent(['catalog']);
      expect(cat.templates.map((t: any) => t.id)).toEqual(
        expect.arrayContaining(['anime_player', 'anime_npc', 'struggle_brother', 'golden_chicken', 'ramen_bowl']),
      );

      const created = runAgent([
        'create', 'test_chef',
        '--template', 'anime_npc',
        '--preset', 'npc_master_kenji',
        '--clips',
        '--project', tmp,
      ]);
      expect(created.created).toBe('test_chef');
      expect(created.validation.ok).toBe(true);
      expect(created.validation.posesChecked).toBeGreaterThan(40);

      const edited = runAgent([
        'edit', 'test_chef',
        '--ops', JSON.stringify([{ op: 'set', path: ['materials', 'band', 'color'], value: [0.1, 0.7, 0.3] }]),
        '--label', 'green headband',
        '--project', tmp,
      ]);
      expect(edited.revision).toBe(2);
      expect(edited.validation.ok).toBe(true);

      const outPng = path.join(tmp, 'test_chef.png');
      const rendered = runAgent(['render', 'test_chef', '--out', outPng, '--size', '128', '--project', tmp]);
      expect(rendered.bytes).toBeGreaterThan(1500);
      expect(fs.existsSync(outPng)).toBe(true);

      const listed = runAgent(['list', '--project', tmp]);
      expect(listed.count).toBe(1);
      expect(listed.assets[0].revisions).toBe(2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
