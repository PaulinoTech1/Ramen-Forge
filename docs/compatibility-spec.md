# Ramen Time engine compatibility specification — contract v2

Audited from `PaulinoTech1/Ramen-Time` at `b4391ea227b558ad5d83863df4a7804c0d5ae91a` (main, 2026-11-13).
The revision named in the brief (`3e3cb051c6`) is an ancestor of it. The local `Ramen Time` working copy
(`2b8ba72`) is an **older snapshot** that predates PBR-lite: its `MeshVertex` has no `u,v` and its `ModelPart`
has no `roughness/metalness/textureSlot`. That makes it **contract v1**, which Mode A does not target.

The repository is authoritative. `node/bridge.ts` → `probeContract()` compiles a probe against the configured
engine checkout and re-derives the values below. An export is never marked verified when they disagree.
The engine fingerprint is a hash of the headers listed in §9 and is recorded in every manifest.

## 1. Vertex layout (`gameplay/mesh.h`)
| Field | Type | Notes |
|---|---|---|
| `x,y,z` | float | model space |
| `nx,ny,nz` | float | **unit length**: `validMesh` requires 0.99 < |n| < 1.01 |
| `shade` | float | 0..1 material multiplier (Forge always writes 1; the light model shades from the normal) |
| `u,v` | float | 0..1 per primitive face: `validMesh` allows -0.0001..1.0001 |

`sizeof(MeshVertex) == 36`. `Mesh` is a **triangle list** (`vertices.size() % 3 == 0`), not indexed.
The Forge reports *source vertices* (distinct authoring vertices) separately from *engine vertices* (3 × triangles).

## 2. Model / material (`gameplay/mesh.h`, `gameplay/visuals.h`)
`ModelPart { Mesh mesh; float r,g,b; float roughness=0.85; float metalness=0; int textureSlot=-1; }`.
There is one flat base colour per part. `textureSlot = -1` means flat colour; slots 0..7 are atlas tiles
(brick, stone, wood, metal, ground, water, foliage, glass). Slots 8..15 are unused.
GPU packing is `LitVertex` = 15 floats / 60 bytes:
`x y z nx ny nz r g b shade u v texSlot roughness metalness`.

## 3. Textures (`gameplay/procedural_textures.h`)
There is a single procedural 256×256 RGBA8 atlas (4×4 tiles of 64 px) generated in code and resident once per context.
Tiles are **detail maps**: luminance carries structure and the part colour carries hue, except water and foliage,
which are tinted. The engine has no file textures, normal maps, emissive maps or model transparency
(`alpha=1` for all lit geometry). The Forge's TypeScript atlas port is byte-identical (FNV-1a64 `7e6a6c2f7617efe2`,
checked by the probe).

## 4. Coordinates and transforms
- Right-handed, **Y up, front +Z**, base at y = 0, centred in x/z (material_kit.h conventions). Units are world units:
  the player is about 1.55 tall and the arena is 16 × 12.
- `transformMesh/transformModel`: uniform scale → rotate about Y → translate. Normals rotate with the mesh.
- **No face culling** (`GL_CULL_FACE` is never enabled): triangles are double-sided. Winding is still emitted
  CCW-outward and checked, because lighting uses the stored normals.
- Gameplay camera (`gameplay/camera.h`, `gfx.h`) is an oblique projection, not a perspective one:
  `screen.x = (x-panX)/(halfH·aspect)`, `screen.y = (y·0.8 − (z−panZ)·0.55 − 1.6)/halfH`,
  `halfH = max(6.4, 9/aspect)/zoom`, and zoom runs 0.5..2. The camera looks from +Z/+Y, so the model's front faces the player.

## 5. Lighting (`gfx.h` GLSL, `gameplay/shadow_map.h`)
- Sun `(0.35, 1.0, 0.65)` with **3-band toon** N·L (1 / 0.68 / 0.42).
- Ambient changes indoors and outdoors, with three warm lantern pools indoors and a rim term.
- Blinn-Phong specular from roughness and metalness. Metalness removes diffuse.
- A fake contact AO darkens surfaces below y ≈ 0.5.
- One 1024² directional shadow map with 2×2 PCF.
The Forge "Engine shader" view compiles this exact GLSL in WebGL2 with defines produced by the engine's own
`shadowShaderDefines()`. The shadow map is not reproduced, so this is an approximation fixture, not a device capture.

## 6. Draw paths and limits
| Path | Used by | Limit / cost |
|---|---|---|
| `GpuScene::model()` (dynamic) | bosses, effects | rebuilt + uploaded **every frame**; scratch flush every 8,190 vertices |
| `GpuScene::cached()` static slots 0–1 | area scene, wet hall | throws past **65,536** packed vertices |
| actor slots 2–13 (12) | players / NPCs | vertex-shader pose by **part index** (`actor_pose.h`) |

Budgets come from `docs/visual/render-budgets.md`:
- Player: 750–1,500 vertices.
- Boss: 800–1,200 vertices (4 × 1,500 + boss + 192 rain must fit 8,190).
- Cross-area static total: under 25,000 triangles.
Frame time is not predicted from polygon counts. It must be measured on device.

## 7. Animation
The engine has no skeletal animation and no skinning. Players animate through vertex-shader **tags** keyed by part index
(torso/head bob and facing, leg and arm swing). Bosses animate by rebuilding the model each frame in C++
(`buildChickenModel` wing flap and wind-up). The Forge exports **static models only** and reports `animation: none_exported`.

## 8. Mode A export (supported)
The Forge generates a header with deduplicated vertex and index arrays that expands into `ramen::Model` through
`gameplay/mesh.h`. The function is `ramen::forge::build<AssetId>()`.

Verification:
1. Contract probe.
2. Host harness compiled with the engine's flags (`cl /std:c++20 /W4 /WX`). It runs `validMesh()` on every part,
   checks `modelBounds`, the part and vertex counts and the 65,536 bound, and compares an FNV-1a64 over
   `litVertex(v, part)` bytes with the Forge compiler. A match means the bytes are identical.
3. Android NDK `-fsyntax-only` check of a TU that calls `GpuScene::model()` and `GpuScene::cached()` from the real `gfx.h`.

Source export emits a warning above 1.5 MB and refuses above 8 MB.

## 9. Fingerprinted headers
`gameplay/mesh.h`, `visuals.h`, `render_cache.h`, `procedural_textures.h`, `shadow_map.h`, `camera.h`, `actor_pose.h`,
`app/src/main/cpp/gfx.h`.

## 10. Drift noted during the audit
`material_kit.h` comments say "6 static slots". `render_cache.h` (authoritative) defines 2 static and 12 actor slots.
The Forge follows `render_cache.h`.
