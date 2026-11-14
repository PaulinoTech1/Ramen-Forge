import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildEngineHost, EngineHost } from '../node/engineHost';
import { checkEngineRoot, findVsDevCmd } from '../node/bridge';
import { docFromTemplate } from '../core/create';
import { defaultPlayerClips } from '../core/anim';

const ENGINE = process.env.RAMEN_ENGINE ?? path.resolve(__dirname, '..', 'engine-ref');
const ok = fs.existsSync(ENGINE) && checkEngineRoot(ENGINE).length === 0 && (process.platform !== 'win32' || !!findVsDevCmd());

describe('engine runtime host', () => {
  it.skipIf(!ok)('serves posed, placed frames produced by the engine code', async () => {
    const d = docFromTemplate('anime_player', 'june', 'June', {}, 'june'); d.animations = defaultPlayerClips();
    const b = await buildEngineHost(d, ENGINE, fs.mkdtempSync(path.join(os.tmpdir(), 'forge-host-')));
    const h = new EngineHost(b.exe, b.key);
    try {
      const info = await h.info();
      expect(info.clips.map(c => c.id)).toEqual(['idle', 'walk', 'dodge', 'throw_charge', 'throw']);
      expect(info.litVertexBytes).toBe(60);
      const buf = await h.pose(1, 0.2, 2, -1, Math.PI / 2);
      const f = new Float32Array(new Uint8Array(buf).buffer);
      expect(f.length / 15).toBe(info.poseVertices);
      let minX = Infinity, maxX = -Infinity, minY = Infinity;
      for (let i = 0; i < f.length; i += 15) {
        minX = Math.min(minX, f[i]); maxX = Math.max(maxX, f[i]); minY = Math.min(minY, f[i + 1]);
        expect(Math.abs(Math.hypot(f[i + 3], f[i + 4], f[i + 5]) - 1)).toBeLessThan(0.01); // unit normals
      }
      expect((minX + maxX) / 2).toBeGreaterThan(1.5); // placed at x = 2 by transformMesh
      expect(minY).toBeGreaterThan(-0.02);
      expect((await h.egg(0, 1, 0)).length / 60).toBe(4 * 6 * 6); // the game egg: sphereMesh(.08,4,6)
    } finally { h.stop(); }
  }, 300_000);
});
