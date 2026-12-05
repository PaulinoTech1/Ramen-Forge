# Ramen Forge: agent handoff

You are taking over **Ramen Forge**, a local-first desktop asset studio (Electron + React + three.js + TypeScript) that builds stylized 3D assets for **Ramen Time**, a custom C++ Android game. Read this file fully before changing anything.

## Hard rules (from the owner)
1. **Ramen Forge is an independent app.** It is never built into Ramen Time and never deployed to the phone (Pixel). Do not add Forge code to the game repo.
2. **Never modify the Ramen Time repository** (`C:\Users\PS5Killer\AndroidStudioProjects\Ramen Time`, or the read-only clone in `./engine-ref`) without explicit owner approval for that specific change. Forge only *reads* an engine checkout to verify exports.
3. **Edit assets in place.** An asset is one file (`assets/<id>/asset.json` in the project). Edits go into that same file. Never fork a copy to make a change. Every save appends an immutable revision; never delete or rewrite history.
4. **Respect the owner's own edits.** Example: June currently has `detail: 1.4` and gold sneakers, set by the owner through the prompt bar. Don't silently undo them; mention trade-offs instead.
5. **A compatibility claim requires proof against the real engine.** "Compatible" means the export compiled against the engine headers and passed the harness. A three.js preview is not proof. Say plainly what was and wasn't verified.
6. Don't commit or push unless the owner asks. The owner authorized the first commit and GitHub push on 2026-11-14. Future commits and pushes still require owner instruction.

## Where things are
- App repo: `C:\Users\PS5Killer\AndroidStudioProjects\Ramen-Forge`
- Engine reference (read-only clone of `PaulinoTech1/Ramen-Time` main @ `b4391ea`): `./engine-ref`. It is gitignored. Its contract is v2 (MeshVertex has uv; ModelPart has roughness, metalness and textureSlot). The owner's local `Ramen Time` working copy (`2b8ba72`) is an OLDER snapshot at contract v1. Don't target it.
- Owner's project: `C:\Users\PS5Killer\Documents\Ramen Forge Projects\Ramen Time Assets`. The main asset is `assets/june/asset.json` (revision 9+).
- App settings: `%APPDATA%\ramen-forge\settings.json` (projectRoot, engineRoot). Engine runtime build cache: `%APPDATA%\ramen-forge\engine-hosts`.
- Toolchain: Windows 11, Node 24, VS 2022 Community `cl` (found via VsDevCmd.bat), Android NDK 29 in `%LOCALAPPDATA%\Android\Sdk\ndk`. Blender 4.0 is installed but not integrated. There's no Rust.

## Commands
```
npm run build        # vite UI + esbuild electron bundles
npm run app          # launch the built app (npm start = build + launch)
npm test             # vitest: 90 tests, including real-engine e2e (MSVC). Keep them green.
npm run typecheck
npm run forge -- contract                       # probe the engine contract
npm run forge -- export <template|asset.json>   # export + verify against engine-ref
npx electron . --capture anime_player.june <outDir>   # headless review renders (PNG) incl. engine-runtime frames
```
Notes:
- Use `.` not `:` in the capture argument: Electron rejects arguments containing a colon.
- On Windows, `cl` runs with a captured VsDevCmd environment and argument arrays (no shell).
- Look at renders with the capture command before claiming visual improvements. This is how all art changes so far were reviewed.

## Architecture (≈4.5k lines)
| Area | Files | Notes |
|---|---|---|
| Asset document | `core/doc.ts` | `AssetDoc`: template ref + params, per-part `overrides`, user `parts`, `materials`, `animations` (clips), provenance |
| Geometry | `core/geom.ts` | box, blob (superellipsoid), lathe, cylinder, tube (parallel-transport sweep), extrude, plate (single-sided decal), deformers. Indexed meshes; normals are NOT authored |
| Compiler | `core/compile.ts` | doc → engine triangle list: transforms, mirror, autosmooth per-corner normals, degenerate removal, validation (validMesh mirror, winding, manifold, UV, budgets, origin and forward), stats, FNV-1a64 hash over packed LitVertex. `compile(doc, settings, { pose })` |
| Engine contract | `core/engineContract.ts`, `docs/compatibility-spec.md` | layouts, limits (scratch 8190, cache 65536), camera, sun, atlas slots, budgets (player 1,500 / boss 1,200 vertices) |
| Atlas | `core/atlas.ts` | byte-exact TS port of `procedural_textures.h` (hash `7e6a6c2f7617efe2`, checked by the probe) |
| C++ export | `core/cpp.ts` | Mode A: compact header with `ramen::forge::build<Name>()`, host harness, NDK engine-path TU |
| Animation | `core/anim.ts`, `core/animExport.ts` | Pose = IK targets (feet, hands) + lean + headPitch + egg. Clips are keyframed poses. Export bakes vertex keyframes (int16 positions, int8 normals) into `pose<Name>(clip, seconds)`, which returns a `ramen::Model` |
| Engine runtime host | `core/engineHost.ts`, `node/engineHost.ts` | a C++ program compiled from the real engine headers + the asset export. It serves frames over stdin/stdout (`pose`, `static`, `egg`, `info`). The Forge draws the exact LitVertex buffers with the engine GLSL (`gfx.h`) |
| Bridge / verify | `node/bridge.ts` | export package (`.ramenasset` dir, sha256 manifest), contract probe, MSVC harness, animation harness, NDK `-fsyntax-only` checks |
| Ops / undo | `core/ops.ts` | validated invertible ops on whitelisted roots, history with slider coalescing, snapshot restore, `validateDoc` |
| Language edits | `core/nl.ts` (local rules), `core/aiPrompt.ts` + `node/providers.ts` (optional OpenAI-compatible LLMs: LM Studio/Ollama local, remote opt-in per job, cost and call limits). LLMs only emit validated ops; they never run code |
| Migration | `core/migrate.ts` | applied on every project read (`node/project.ts`). `anime_june` → `anime_player`; adds missing template materials |
| Storage | `node/project.ts` | path-safe project folder, immutable revisions, audit log |
| UI | `src/App.tsx`, `src/AnimPanel.tsx`, `src/viewport.ts`, `electron/*` | sandboxed renderer, IPC allow-list in `electron/preload.ts`. Tabs: Inspect, Materials, Animate, Validate, Export, History, AI |

## Templates
- `anime_player` (v2): the continuous-body anime player with presets for all 12 engine players (`PLAYER_PRESETS`; identity and secondary colours copied from `gameplay/players.h` and `models.h`). Variants: hairStyle (spiky, long, ponytail, short), headwear (none, headband, cap, bandana), heldItem (none, spoon, ladle, notebook, towel). It includes the pose rig used by animation. **Part ids are stable contracts** (overrides key on them), so don't rename them.
- `anime_june`: legacy and hidden. It only keeps old revisions readable.
- `golden_chicken` (v4): regal Gilded Champion (1,098 vertices), Blackflame Phoenix (1,188) with permanent animated black flames, and green Deranged Poltriumph (1,056). Each has idle + four attacks; see latest direction below. The frozen v3 builder preserves older revision geometry.
- `ramen_bowl` (prop).

## Current state of June (player 1)
- Animated pose: 1,500 engine vertices at detail 1.0 (static 1,464). Tests pin every preset and every hair, headwear and item combination at ≤1,500, both static and animated.
- Clips: idle (2 s), walk/jog (0.4 s, 8 keys), dodge (0.42 s; peak inside the game's 0.18 s burst), throw_charge (hold), throw (egg released at 0.42 s).
- Verified: June's export compiles against the engine headers. 85–99 decoded poses pass `validMesh()`, and the C++ decode is bit-identical to the TS decode. Both the static and animated TUs type-check against `GpuScene::model()` with the NDK.
- The Animate tab's "Run in the game engine" plays clips through the engine runtime host (≈0.5 ms per pose). The "Arena demo" uses the game's numbers from `arena.h`: walk 4 u/s, dodge 0.18 s at 10 u/s, egg 15 u/s.

## Known limitations / open work (prioritized)
1. **Not integrated into the game.** It needs one owner-approved call site in `native.cpp`: choose the clip from player state (moving → walk, `dodgeTime > 0` → dodge, `charging` → throw_charge, throw event → throw) and draw `poseJune(clip, t)` via `GpuScene::model()`. The resident actor-cache path can't be used as-is: it poses parts by index 0–10 with one colour per part (`actor_pose.h`). Propose the change; don't make it unasked.
2. **Foot sliding.** The jog's feet cover ~1.8 u/s and the game moves at 4 u/s. Either scale playback by speed at the call site (documented in the clip notes) or author a longer run stride. Leg reach is ~0.46 units, and IK clamps beyond it.
3. **Budget with owner settings.** June at detail 1.4 is 2,031 vertices per pose (target 1,500, hard 3,000). The dynamic path re-uploads ~88–120 KB per animated player per frame. Device performance has not been measured.
4. Not started: the anime ramen chef/NPC templates (beyond the player), the Worcester storefront (environment milestone), Blender automation, a text/image-to-3D backend, skeletal skinning, and the Mode B binary package (design-only in `docs/package-format.md`; gated until an engine importer exists).
5. Art polish ideas: a jacket hem zig-zag where the 7-sided pelvis meets the 6-sided jacket; shoes are boxy; the Golden Chicken now fits the boss target in all three authored phases.
6. The LLM provider path is implemented but has never been run against a live model. GUI dialog flows (project create/open) have no automated UI test.
7. The Linux build path (g++) is untested.

## Working conventions that have worked
- Change template code → run `npm test` → run the capture command → look at the PNGs (front, back, side, top, oblique, `anim_*`, `engine_live_*`) → fix → repeat.
- For every template change, re-check budgets for all presets (`tests/player.test.ts`, `tests/anim.test.ts`).
- When template geometry changes meaningfully, bump the template `version`, and update the owner's asset file via a script that applies ops and saves a labeled revision (see the `.forge-build/*.ts` scripts for examples; that folder is scratch and gitignored).
- Verify the owner's actual file: `npm run forge -- export "<project>/assets/june/asset.json" --out "<project>/exports"`.
- Report honestly: what was verified, against what, and what remains unverified.

## Current owner direction and roster delivery (2026-11-14)

**Assets only for now. Do not proceed with game integration.** The owner approved
a gilded champion -> armored bruiser -> blazing crown-and-wings progression.
This deliberately differs from the engine's Phoenix / Poltriumph phase palettes.

The owner's project now contains June plus Theo, Wren, Sol, Noor, Pax, Ember,
Nori, Ciel, Lou, Inez and Reed, and golden_chicken_phase1/2/3 (15 assets total).
The eleven new players use existing anime_player presets with all five editable
clips; their animated poses are 1,287-1,500 vertices. Boss phases are static
models, not a complete animated encounter. Boss attack clips and gameplay remain
out of scope for this delivery.

The other players have initial immutable revision 1. Bosses have revision 2 after
visual polish; revision 1 is preserved. June's working file and all revision
files were checked byte-for-byte unchanged (detail 1.4 and gold shoes retained).

All fourteen new actual-file exports passed engine-ref v2 contract, host harness
and NDK checks. All eleven player exports also passed the animation harness
(85 decoded poses each, matching decode hashes). Captures were inspected for all
new assets; no device-performance claim is made.

Recreate only missing assets using cli/create-roster.ts; it never replaces
existing assets. See docs/asset-roster.md. Local review gallery and evidence:
<project>/exports/roster-review/index.html and results.json.
Source changes remain uncommitted; do not commit or push without owner instruction.

## Library refresh (2026-11-14)
The Library now has a Refresh button and asset count, retains Open project while
an existing project is open, and refreshes on window focus. Refresh updates the
list only, preserving the selected document and undo state. Failed refreshes show
an error and retain the last successful list. Asset rows support Enter/Space.
Choosing another project saves the current document before opening the dialog.

Validation: 87 tests, typecheck and build passed. An isolated Electron UI smoke
check used a read-only fixture of the actual project (now 16 assets, including an
owner-created asset id blank). It verified discovery of an added asset, selection
of all 16 rows, focus refresh, list preservation on error, and recovery. Screenshot:
.forge-build/library-smoke.png. Project-selection dialogs were not exercised by
that smoke check. The updated app was launched without closing existing windows.

## Mythic boss art and attacks (latest direction, 2026-11-14)

This supersedes the original gilded / armored / orange-blazing progression:
the owner now requires a poised regal gold phase 1, jet-black supernatural flames
on phase 2's actual resting model that move during animation, and a deranged green
phase 3. Existing ids golden_chicken_phase1/2/3 remain unchanged.

golden_chicken v4 has an explicit boss rig and phase-specific poses stored in
Pose.boss, plus body lean, head pitch and visual body offset. Each asset now has
revision 3 with one idle and four attacks. Counts static/animated: 1098 / 1188 /
1056 vertices. Names: Gilded Champion, Blackflame Phoenix, Deranged Poltriumph.

core/templates/golden_chicken_v3.ts freezes the pre-mythic builder; core/resolve.ts
passes the document template version. Tests pin all three v3 verified geometry
hashes. Primary ids are retained; v4 mirrors have explicit opposite-side ids for
independent animation. Player clips do not require the optional boss channels.

Validation: 87 tests, build, typecheck; all actual exports passed contract, static
and animation MSVC harnesses and NDK checks. 533 decoded boss poses checked.
All 15 boss clips played in an isolated read-only-fixture Electron UI check.
Prior revision files, June, other players and owner blank asset unchanged.
See docs/asset-roster.md and .forge-build/mythic/ for the full evidence and limits.

## Phase 2 yellow/fire correction (latest, 2026-11-14)
The owner rejected the dark overall plumage. Phase 2 must remain clearly YELLOW
with dark accents, and visible black flames must actually move on the asset.
Phase 2 is now revision 4 / template v5: bright yellow body and head, bronze
accents, permanent jet-black flames. Geometry cost stays 1188 vertices. Existing
idle and four attack clips are unchanged; black_flame_loop is appended as a sixth
clip. v5 strengthens flame curl/twist/stretch and varies the tongues. v4 retains
its earlier deformation branch; tests pin the previously verified static and
sampled v4 pose hashes. Phase 1/3 remain revision 3 / v4, unchanged.

In Inspect/Materials, Live black flames is enabled by default and animates the
viewport only (no document writes). Animate automatically selects/plays the
continuous flame loop. Capture mode disables ambient playback for deterministic
shots. The preview loop is cancelled on tab, asset, mode or toggle changes.

Validation: 90 tests, build and typecheck passed; actual phase-2 export passed
contract/static/animation MSVC harnesses (224 poses, six clips) and NDK checks.
A read-only actual-file-fixture UI check measured 19887 changed pixels in live
Inspect versus 0 paused, 4710 changed pixels in auto-playing Animate, all six clips
played, and no preview-triggered autosaves. See .forge-build/yellow-fire/.

## Initial GitHub publication (2026-11-14)
The owner requested committing and pushing Forge with its assets. The editable
project snapshot in projects/ramen-time-assets includes all 16 working documents
and their existing revisions; original project files were not changed. Open that
folder through Open project. Generated exports, engine-ref, runtime settings and
credentials are excluded. Snapshot synchronization is explicit; see projects/README.md.

## AI-Agent-Native Workflow (structured JSON CLI + headless visual QA)
Ramen Forge now exposes a zero-friction, JSON-first CLI (`cli/agent.ts`) and pure-TypeScript headless 3D turnaround renderer (`node/headlessRender.ts`, no Electron/GPU/Python needed):
```
npm run agent -- catalog                                              # inspect all templates, params, materials, presets & budgets
npm run agent -- list                                                 # audit all 43 assets in projects/ramen-time-assets
npm run agent -- inspect <assetId|template>                           # full part vertex breakdown, params, materials & issues
npm run agent -- create <id> --template anime_npc --preset <p> --clips
npm run agent -- edit <id> --ops '[...]' --label "reason"             # atomic preflight-validated in-place revision
npm run agent -- render <assetId> --out review.png --size 320         # instant 4-angle headless 3D visual QA turnaround
npm run agent -- validate --all                                       # full static + animated pose verification
npm run agent -- uplift --ensure-bowl --include-npcs                  # unattended batch uplift across the entire project
```
External agent frameworks (Gemini / OpenAI / MCP) can import `AGENT_TOOL_SCHEMAS` from `core/aiPrompt.ts`.
