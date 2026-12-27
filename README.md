# Teardown Headless Runtime v0.2.0

Independent headless Lua/voxel test runtime for Teardown mods. It is not the proprietary Teardown engine, a replacement game, a dedicated multiplayer server, or a full rigid-body simulator. No game assets or scripts are redistributed.

## Quick start

Requirements: Node.js 24 and a native Lua 5.1 executable. No game installation, mod, companion project or GPU is required for the synthetic test suite.

```powershell
npm ci
npm test
node runner.mjs --run examples/geometry-probe --frames 120
```

The runtime discovers Lua 5.1 on PATH, or reads the absolute executable path from `TEARDOWN_LUA51`. It validates the interpreter version. Windows is the currently tested platform. Native interpreter installation is the user's choice.

Test any trusted local compatible v2 mod with explicit paths:

```powershell
node runner.mjs --run "C:\path\to\mod" --entry main.lua --frames 120
node runner.mjs --scene "C:\path\to\main.xml" --graph-vox
node runner.mjs --run "C:\path\to\mod" --scene "C:\path\to\main.xml" --geometry-preview --frames 120
```

Each frame emits JSONL with query, line and impulse counts. Files and saves are not modified. The supplied example is a generic spatial probe, not a game mod dependency.

Optional local stock-scene smoke tests:

```powershell
node runner.mjs --maps --game-root "C:\Program Files (x86)\Steam\steamapps\common\Teardown"
```

Alternatively use `TEARDOWN_GAME_ROOT`. Game resources are read in place, never shipped. The map matrix is pinned to one observed installation; resource drift in other versions is reported instead of hidden.

### Import modes

- `--raw-vox`: legacy raw single-model import (no scene graph, IMAP or Teardown pivot).
- `--graph-vox`: multi-model nTRN/nGRP/nSHP/LAYR, named object selection, translations, signed permutations including mirrored axes, hidden layers, IMAP material slots. Models are baked into oriented occupancy and the asset is rebased to bottom center. Teardown-specific pivot and palette behavior still require differential tests.
- `--geometry-preview`: graph import plus repeating brush patterns, center-based ordered subtractive hole brushes, prefab instances and frozen static previews of dynamic props/bodies. Joints, ropes, wheels, water and vehicle *physics* are explicitly not simulated; child geometry is traversed. Prefab anchors and brush offsets are approximate.

Unsupported XML entities, animated/malformed graphs, unknown named objects, cycles, and resource-budget violations fail explicitly. Scene scripts are listed but not executed; no game save or install is modified. Unphysical palette entries are omitted from physical occupancy in graph mode. Reserved material slots are retained as occupied unknown, with no calibrated mass assumption. VOX parsing is independent; if RGBA is missing, preview colors are neutral.

## Architecture / current fidelity

- **Script host:** actual Lua 5.1 interpreter; separate server/client environments, include chunks with their own locals, shared snapshots checked for client mutation, deterministic RNG, registry isolated in memory, queued local RPC, scripted input and fixed/variable callbacks. Phase order and include/linkage approximations require real-game conformance tests.
- **World:** numeric handles, static world body and dynamic body fixture ownership, rigid transforms, occupancy at zero-based indices, implicit solid cuboids (no per-voxel allocation for a 4-million-voxel ground plane), sparse occupancy and removal, calibrated mass/COM from occupied voxel volumes. Packed imports reuse palette descriptors.
- **Spatial:** linear shape broadphase, oriented shape-local voxel ray traversal, material lookup, AABB, one-query filter consumption and exclusions. Shape bounds represent declared extents; no native broadphase, automatic trimming, exact overlap/closest-point on arbitrary sparse shapes or thick rays.
- **Physics:** COM impulse updates translational velocity. This is intentionally a **velocity-only** fixture; no position integration, contact/friction, angular dynamics, joints, sleep, vehicle solver, gravity motion or fragmentation. Off-center impulses with torque fail explicitly. Empty vehicle/event sets are fixture assumptions.
- **Render:** captures 3D debug lines and crosses; no UI draw calls, audio or graphics renderer. Unsupported meaningful API calls fail rather than report success. This is a trusted-script development tool, not a security sandbox for hostile Lua.
- **Map ingestion:** see import modes; boundary polygon becomes rectangular XZ bounds. XML Euler/pivot/default material assumptions are not yet numerically calibrated against the actual game. Large scenes require additional chunked storage and import work.

The only JavaScript runtime dependency is fast-xml-parser; VOX parsing, scene graph, simulation and scripting adapters are implemented in this project. A native Lua 5.1 interpreter is a separate, clearly specified requirement.

## Game scene matrix

All paths in fixtures/game-maps.mjs are relative to the installed game's root. No assets are copied. v0.2.0 imports and executes the generic Lua probe on the following local scenes. Counts are importer occupancy records including implicit ground, not official game counts.

| Scene | Shape count | Occupied voxel records |
|---|---:|---:|
| Basic | 2 | 4,014,335 |
| Scripting Showcase | 5 | 248,875 |
| Shape Manipulation | 4 | 228,896 |
| Spawning | 11 | 229,276 |
| Simple House (static geometry preview) | 99 | 4,270,887 |

Simple House uses 10 local VOX resources, 3 prefab instances, 3 frozen body entities, 25,140 center-subtracted voxels. Its controlled interior ray pair yields floor/ceiling heights 0.300 m and 5.600 m in the imported preview. This is evidence for the preview, not validation of the closed engine. Physical vehicle and joint features are not included. Castle exceeds the current raw resource budget; larger maps are deferred until spatial indexing and bounded chunked import.

## Development

`npm test` runs synthetic VOX, graph, XML, pure Lua core and generic example integration tests. `npm run maps` is optional and requires a local compatible game installation. Tests do not depend on third-party or user mods.

See [official API](https://www.teardowngame.com/modding/api.html) and [MagicaVoxel published format extension](https://github.com/ephtracy/voxel-model/blob/master/MagicaVoxel-file-format-vox-extension.txt). Native source code is not part of this project. Next milestones: game-vs-runtime differential trace; spatial index and streamed map loading; contact backend.
