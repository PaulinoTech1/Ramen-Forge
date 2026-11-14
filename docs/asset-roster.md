# Mythic boss assets and attack clips

Scope: Forge authoring only. The game checkout and engine reference are unchanged.

## Current phase direction

| Asset id | Library name | Vertices, static and animated | Clips |
|---|---|---:|---|
| golden_chicken_phase1 | Phase 1 - Gilded Champion | 1098 | Regal vigil, Royal decree, Solar breath, Heavenly thunder, Crowned dive |
| golden_chicken_phase2 | Phase 2 - Blackflame Phoenix | 1188 | Living blackflame, Ashen folding/reappearance, Blackflame scream, Cinder brood cast, Eternal blackfire eruption |
| golden_chicken_phase3 | Phase 3 - Deranged Poltriumph | 1056 | Unhinged twitch, Rabid double peck, Crooked wing snatch, Deranged ricochet, Plague-comb frenzy |

This supersedes the earlier armored/bruiser and orange final-phase design.
Phase 1 is upright and regal, with an open solar halo and crimson/gold mantle.
Phase 2 has permanent jet-black flame meshes on the resting model. Their vertices
bend, twist and stretch in the idle and attack clips; no external particle system
or shader effect is needed to see them. Phase 3 is green, with unequal eyes,
pinpoint pupils, a cocked head, an open beak and ragged asymmetric wings.

Each phase has one looping idle and four one-shot attacks with wind-up, strike
and recovery. Attack clips return to the base pose. They animate the model only:
they do not simulate damage, collision, teleportation, projectiles or game combat.

## Storage and compatibility

All three existing asset ids and paths are retained. Their asset.json files are
now revision 3, template golden_chicken v4. Every pre-existing revision file,
June, the other players and the owner's blank asset were verified byte-for-byte
unchanged. Existing v3 revisions resolve through the frozen v3 builder; tests pin
their original verified geometry hashes. Earlier template versions retain the
same pre-mythic fallback behavior they had before this task.

The v4 builder keeps primary part ids and gives mirrored rig pieces explicit
opposite-side ids so left/right wing and head motion are independent. Old v3
overrides continue through the legacy builder. Boss channels are optional in the
pose schema, keeping all existing player clips readable.

## Verification

- 87 tests passed, including every player preset, boss attack frames, deterministic
  animation decoding, loop/one-shot recovery, flame mesh presence and deformation,
  vertex budgets, malformed boss-channel rejection, and historical v3 hashes.
- Build and TypeScript checks passed. The existing Vite mixed-import warning remains.
- All three actual-file exports passed the real engine-ref v2 contract probe,
  static harness, animation harness and static/animated NDK syntax checks.
- Animation harnesses checked 167 / 181 / 185 decoded poses (533 total), with
  validMesh on every part and matching C++/TypeScript decode hashes.
- Captured 64 images per phase, including editor attack samples and engine-runtime
  frames. Front, oblique and attack views were inspected.
- Isolated Electron UI checks, using read-only fixtures of the actual saved files,
  confirmed all 15 clips can be selected and played in Animate, and boss keyframe
  channels are shown. Actual native-window interaction was not automated.
- No Pixel performance test or game integration was performed.

## Using the assets

Use the newly built Forge window. Select a named phase in Library, open Animate,
select an idle or attack and press Play. In phase 2, Living blackflame loops the
modeled flame motion. Select a key marker to edit wing spread/reach, beak opening,
head tilt, tail pitch and blackflame curl. The local reference-engine preview also
supports the generated boss pose functions; the player-only arena demo is hidden.

The owner's project is:
C:/Users/PS5Killer/Documents/Ramen Forge Projects/Ramen Time Assets

Review gallery: exports/roster-review/index.html.
Task evidence: .forge-build/mythic/results.json, before.json, per-phase PNGs,
applied-ops.json, UI playback screenshots, and exported verification.log files.

The other eleven players retain their existing five clips and 1500-vertex budget.
Their existing foot sliding is unchanged. No source changes have been committed or pushed.

## Phase 2 correction: yellow plumage and immediately visible fire

The current phase-2 asset is revision 4 / template v5. Its body and head are bright
yellow, with dark bronze accents and separate jet-black flame geometry. The five
previous idle/attack clips are preserved and a sixth clip, Black flames
(continuous), is appended. It drives the flames only; the body stays still.

Live black flames in the main preview is on by default in Inspect and Materials.
It is a viewport preview and does not edit or autosave the asset. Animate selects
and plays the dedicated flame loop automatically. A read-only UI fixture confirmed
visible rendered motion (19887 changed pixels in Inspect; zero when paused),
automatic Animate playback, six working clips and no preview-triggered saves.

The latest phase-2 export passed all contract, mesh, animation (224 decoded poses)
and NDK checks at 1188 vertices per pose. All 90 tests, build and typecheck passed.
Earlier v4 geometry/motion hashes are pinned in regression tests. Phase 1, phase 3,
all other assets, and every existing revision file were preserved. Updated evidence
is under .forge-build/yellow-fire/ and exports/roster-review/yellow-fire-results.json.
