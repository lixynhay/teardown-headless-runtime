# Changelog

## 0.2.0 — 2026-12-27

- Independent VOX container and bounded scene graph parser with named selection, translations, signed rotations/reflections, hidden-layer handling and IMAP material association.
- Preview importer for repeating brushes, subtractive holes, local prefab instances and fixed geometry of dynamic props/bodies.
- Direct packed-voxel ingestion, shared palette descriptors and imported material mass lookup.
- Five optional stock-scene smoke tests, including Simple House interior rays.
- Self-contained synthetic tests and generic example independent of any installed mod or game.
- Native Lua 5.1 discovery/configuration and pinned XML parsing dependency.
- Import conventions still approximate; no contact or vehicle physics.

## 0.1.0 — 2026-12-27

- Independent Lua 5.1 host, server/client callbacks and RPC, isolated registry/input.
- Implicit cuboids, sparse voxels, rotated shape queries, material/voxel lookups, mass/COM and center impulse velocity fixture.
- Local XML and limited raw VOX import.
- Four stock-scene smoke tests; no native engine parity, contact physics or game asset redistribution.
