# Ramen Forge

A local-first desktop studio for making stylized 3D assets for the **Ramen Time** custom C++ engine.
It is a separate application. It is never built into the game and never deployed to the phone, and it does not modify
the Ramen Time repository: it reads a checkout of it to verify exports.

```
npm install          # electron + esbuild need their install scripts approved (npm install-scripts approve electron esbuild)
npm run start        # build and launch the desktop app
npm test             # 90 tests: geometry, compiler, animation, storage, real-engine end-to-end
npm run forge -- contract                        # probe the engine contract
npm run forge -- export golden_chicken           # export + verify from the command line
npm run capture -- golden_chicken out/captures   # headless review renders
```

**Engine path.** The app needs a Ramen Time checkout at contract v2 (current `main`). By default it uses
`./engine-ref`, a read-only clone. You can change it by clicking the engine badge in the title bar.
Verification on Windows uses Visual Studio 2022 `cl` with the engine's own flags. The optional Android check uses the
NDK in `%LOCALAPPDATA%\Android\Sdk\ndk`. On Linux it uses `g++`; this path is not yet tested.

## Included assets
Open `projects/ramen-time-assets` from Forge to browse the included editable project.
It contains all 12 players, three boss phases and the owner's additional asset,
with immutable revision history. See [project notes](projects/README.md).

## Architecture
| Layer | Where | Notes |
|---|---|---|
| Editable source (`AssetDoc`) | `core/doc.ts` | template params + per-part overrides + user parts + materials |
| Geometry backends | `core/geom.ts`, `core/templates/*` | box, superellipsoid, lathe, tube, extrude, plate, OBJ import; procedural templates |
| Compatibility compiler | `core/compile.ts` | triangle-list expansion, autosmooth normals, validation, budgets, LitVertex hash |
| Mode A codegen | `core/cpp.ts` | compact C++ → `ramen::Model`; host harness; NDK engine-path TU |
| Engine bridge | `node/bridge.ts` | contract probe, export package, MSVC/NDK verification (argument arrays, no shell) |
| Structured edits | `core/ops.ts` | validated, invertible ops; undo/redo; diffs |
| Language | `core/nl.ts`, `core/aiPrompt.ts`, `node/providers.ts` | built-in local interpreter; optional OpenAI-compatible providers (LM Studio/Ollama/remote opt-in) |
| Storage | `node/project.ts` | project folder, immutable revisions, audit log |
| UI | `src/` (React + three.js), `electron/` | sandboxed renderer, IPC allow-list |

Electron was chosen over the suggested Tauri stack because this machine has Node, MSVC and the NDK but no Rust
toolchain. It also lets the compiler, validator and codegen run as **one TypeScript codebase** shared by the UI, the CLI and the tests.

## Status against the milestones
| Milestone | State |
|---|---|
| 1 Working app | **Done.** Desktop UI, projects, viewport (orbit, pan, zoom, persp/ortho, 6 views, wire/normals/UV/silhouette, bounds, grid, gizmos, lighting), library, primitives + OBJ, materials, save/reload, undo/redo |
| 2 Export proof | **Done (host + NDK).** The ramen bowl and the Golden Chicken export to `ramen::Model`, compile against the real headers, pass `validMesh()`, and produce bit-identical LitVertex data. **Not done:** integration into a live Ramen Time scene and an on-device capture, which need your authorization to change the game and a device or emulator |
| 3 NL editing | **Done (local).** The built-in interpreter covers proportions, materials, colours, show/hide, move/rotate/scale and detail, with diff preview, apply/discard, undo, and AI revisions saved before and after. The LLM provider path is implemented but has not been run against a live model |
| 4 Anime character | **Player template done.** Continuous-body anime player with presets for all 12 players (June first); 1,500-vertex budget pinned by tests. **Animation (Stage 1):** IK pose rig + clips (idle, walk, dodge, throw charge, throw egg) stored in the asset, previewed live, exported as baked keyframes with `pose<Name>(clip, seconds)` returning a `ramen::Model`; every pose verified with the engine's `validMesh()`. Not yet wired into the game (needs one approved call site); no skeletal skinning in the engine |
| 5 Golden Chicken phases | **Three animated phases authored.** Regal gold champion, yellow Blackflame Phoenix with permanent animated black flames, and green Deranged Poltriumph. All fit the 1,200 boss vertex target. See [asset roster](docs/asset-roster.md) for verification scope. |
| 6 Storefront | **Not started** |
| 7 Advanced | Mode B is design-only (gated). No Blender integration, skeletons or text-to-3D |

## Limitations (stated plainly)
- The "Engine shader" view runs the engine's real GLSL in WebGL2 with the engine's camera uniforms. It has no shadow map
  and is not a device capture, and it is labelled that way everywhere.
- The built-in interpreter edits what templates and parts expose. It cannot invent new geometry from a description.
  New asset types need a template, primitives, an OBJ import, or a future Blender or 3D-generation backend.
- Material features the engine cannot render (emissive, opacity) are kept in the source and listed as differences
  on export. Nothing is silently dropped.
