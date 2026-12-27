# Project instructions
- Keep the runtime independent of particular mods, local companion repositories and developer-specific paths.
- Windows native tooling; no WSL requirement. Use a configured or discoverable native Lua 5.1 executable.
- Keep installed Teardown and user mod folders read-only inputs.
- Never commit game assets, copied game scripts, executables, generated map data, actual saves, private logs, or private integration test code.
- New engine/API behavior must be independently implemented and labelled approximate until validated against reproducible game traces.
- Unsupported physics/API must fail explicitly; do not silently substitute success.
- Keep deterministic unit/integration tests; run npm test before commits, and optional map tests when installed inputs are available.
- Avoid version increments for small fixes. Commit useful checkpoints locally.
