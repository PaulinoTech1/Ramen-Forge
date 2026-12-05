// Ramen Time engine compatibility contract, as audited from the engine source
// (see docs/compatibility-spec.md). The engine probe harness
// (engine-harness/contract_probe.cpp) re-derives these values from the real
// headers and the Forge refuses to mark exports verified if they disagree.
import type { TextureKind } from './doc';

export const CONTRACT_VERSION = 2; // v1 = pre-PBR-lite (no uv/material); v2 = uv + roughness/metalness/textureSlot
export const COMPILER_VERSION = '1.0.0';

export const ENGINE = {
  meshVertexFloats: 9, // x y z nx ny nz shade u v
  meshVertexBytes: 36,
  litVertexFloats: 15, // x y z nx ny nz r g b shade u v texSlot roughness metalness
  litVertexBytes: 60,
  scratchVertices: 8190, // GpuScene::capacity: dynamic draw flush size
  staticCacheVertexLimit: 65536, // GpuScene::cached throws past this
  renderCacheStaticSlots: 2,
  renderCacheActorSlots: 12,
  atlasSize: 256, atlasTilesPerSide: 4, atlasTilePx: 64, atlasTileCount: 8,
  defaultRoughness: 0.85, defaultMetalness: 0, flatTextureSlot: -1,
  camera: { tiltY: 0.8, tiltZ: 0.55, offsetY: -1.6, baseHalfHeight: 6.4 },
  sunDir: [0.35, 1.0, 0.65] as [number, number, number],
  shadow: { mapSize: 1024, biasBase: 0.0015, biasSlope: 0.0035, floor: 0.2 },
  validMesh: { normalMin: 0.99, normalMax: 1.01, uvMin: -0.0001, uvMax: 1.0001, shadeMin: 0, shadeMax: 1 },
  cullFace: false, // native.cpp never enables GL_CULL_FACE: triangles are double sided
  coordinate: { up: '+Y', forward: '+Z', handedness: 'right', units: 'world units (player ~1.55 tall, arena 16x12)', origin: 'base at y=0, centred in x/z' },
} as const;

export const TEXTURE_SLOTS: Record<TextureKind, number> = {
  flat: -1, brick: 0, stone: 1, wood: 2, metal: 3, ground: 4, water: 5, foliage: 6, glass: 7,
};

export interface BudgetProfile {
  id: string; label: string;
  targetVertices: number; // documented budget (engine vertices = 3 x triangles)
  hardVertices: number; // beyond this export needs explicit approval
  maxExtent: number; // world units
  drawPath: 'dynamic' | 'static-cache' | 'actor-cache';
  note: string;
}

// From docs/visual/render-budgets.md section 5 and gfx.h.
export const BUDGETS: Record<string, BudgetProfile> = {
  prop: { id: 'prop', label: 'Prop', targetVertices: 10000, hardVertices: 18000, maxExtent: 6, drawPath: 'static-cache', note: 'Forge planning target: render-budgets.md has no per-prop budget, only per-area static totals (one cached draw per area).' },
  character: { id: 'character', label: 'Player / NPC', targetVertices: 15000, hardVertices: 24000, maxExtent: 3, drawPath: 'actor-cache', note: 'render-budgets.md: player 750-1,500 vertices; 4 players ~6,000 worst case.' },
  boss: { id: 'boss', label: 'Boss', targetVertices: 15000, hardVertices: 24000, maxExtent: 6, drawPath: 'dynamic', note: 'render-budgets.md: boss 800-1,200 vertices; 4x1,500 players + boss + 192 rain must fit the 8,190 scratch.' },
  environment: { id: 'environment', label: 'Environment', targetVertices: 9000, hardVertices: 30000, maxExtent: 24, drawPath: 'static-cache', note: 'Cross-area static total must stay under 25,000 triangles.' },
};
