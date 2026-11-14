# `.ramenasset` package format — schema v1

A package is a **directory** named `<assetId>.ramenasset/`. Every file is listed with its SHA-256 in the manifest.

| Path | Content |
|---|---|
| `manifest.json` | the manifest below |
| `asset.json` | the editable source document (`AssetDoc`, schema v1); reopen it in Ramen Forge to keep editing |
| `engine/<id>_model.h` | Mode A generated C++ (`ramen::forge::build<Id>()`) |
| `engine/<id>_harness.cpp` | host verification harness (real engine headers) |
| `engine/<id>_engine_path.cpp` | NDK type-check against `GpuScene` in `gfx.h` |
| `materials.json` | per engine part: colour, roughness, metalness, textureSlot, and the source part ids |
| `validation.json` | issues, the "what will look different" list, and stats |
| `thumbnail.png`, `previews/*.png` | editor previews; `engine_shader_fixture.png` is labelled a fixture, **not** a device capture |
| `verification.log` | probe, harness and NDK output (only after verification) |

## manifest.json
```jsonc
{
  "schemaVersion": 1,
  "assetId": "golden_chicken", "name": "...", "category": "boss",
  "revision": "r7-1a2b3c4d",                 // project revision + content fingerprint
  "engine": "Ramen-Time", "engineContractVersion": 2, "engineFingerprint": "27e5d5fd4285973d",
  "compilerVersion": "1.0.0",
  "coordinateSystem": "Y_UP", "forward": "+Z", "handedness": "right", "units": "world", "origin": "base_center",
  "exportMode": "cpp_model",
  "cpp": { "header": "engine/golden_chicken_model.h", "function": "ramen::forge::buildGoldenChicken", "includes": ["gameplay/mesh.h"], "bytes": 81234 },
  "conversion": { "settings": { "lodFactor": 1, "mergeByMaterial": false }, "settingsHash": "…", "sourceHash": "…", "litHash": "…" },
  "meshes": [{ "index": 0, "name": "Body", "partIds": ["body"], "engineVertices": 270, "sourceVertices": 60, "material": "gold", "placeholder": false }],
  "materials": [{ "id": "halo", "name": "Sun halo", "unsupported": ["emissive"] }],
  "animations": [],
  "stats": { "sourceVertices": 743, "engineVertices": 1644, "triangles": 548, "parts": 17, "meshBytes": 59184, "gpuBytes": 98640, "perFrameUploadBytes": 98640, "drawPath": "dynamic" },
  "compatibility": {
    "mesh": "verified_host_harness | verification_failed | requires_engine_verification",
    "enginePathCompile": "verified_ndk_syntax | skipped | failed",
    "engineRender": "not_captured_requires_device_or_emulator",
    "material": "mapped | lossy_documented",
    "animation": "none_exported",
    "binaryPackage": "not_available_no_engine_importer"
  },
  "provenance": { "createdBy": "Ramen Forge", "backend": "procedural-template:golden_chicken@1", "license": "...", "sources": [] },
  "verification": { "at": "...", "engineFingerprint": "...", "summary": ["..."] },
  "files": { "asset.json": "<sha256>", "engine/golden_chicken_model.h": "<sha256>" }
}
```

Determinism: the same `asset.json` with the same settings, compiler version and contract version produces byte-identical
`engine/*.h` and the same `litHash`. Tests cover this. The source fingerprint tells you whether a re-export is needed.

## Mode B: compact binary mesh (design only, gated)
The proposed layout is a little-endian `RMSH` header (version, part count) followed by, per part, an 8-byte material record
(rgb as unorm8, roughness and metalness as unorm8, slot as int8), a uint32 vertex count and the vertices as
float32×9 (or a quantized variant). Index compression is optional.

**Not implemented as an export.** No engine importer exists, and the brief says a binary nothing can load is not a delivery.
Turning it on needs a separately authorized engine change (`gameplay/` loader plus tests), its own benchmark, and a
contract version bump. Mode A does not depend on any of that.
