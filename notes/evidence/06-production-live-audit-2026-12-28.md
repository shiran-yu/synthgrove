# Evidence 06: Live Production & Preview Verification + Local Clean Rebuild (2026-12-28)

- **Captured (UTC):** 2026-12-28T17:25Z–17:40Z
- **Production URL:** `https://synthgrove.amplify.app/` (`https://synthgrove.backend.amplify.app`)
- **Preview URL:** `https://preview-dpso--synthgrove.amplify.app/` (`https://source-upload-ea591c--synthgrove.backend.amplify.app`)
- **Compliance & License:** Added OSI MIT `LICENSE` (`Copyright (c) 2026 Shiran Yu`) and `"license": "MIT"` in `package.json`.

## 1. Clean Local Install, Build & Test Re-Run (`2026-12-28`)

- `npm ci --no-audit --no-fund`: **125 packages installed cleanly in 8 s**
- `npm run build` (`tsc -b && vite build`): **PASSED in 700 ms, 0 TypeScript errors**
  - Entry JS (`dist/assets/index-*.js`): **474.71 kB raw / 146.94 kB gzip**
  - Total JS across 14 code-split chunks: **~197 kB gzip**
  - CSS (`dist/assets/index-*.css`): **52.03 kB raw / 9.41 kB gzip**
- `npm test` (`vitest run`): **3 test files passed, 11/11 tests passed in 5.98 s**
  - `tests/audio-engine.test.ts` (5/5): 32-D centered unit vectors, cosine spread, morph/diff ranking, stereo WAV + MIDI encoders, plus expanded diff keys & tweak-preserving Share URL round-trip
  - `tests/postgres-migrations.test.ts` (5/5 on PGlite PG19): migrations, RLS, planner checks (`enable_seqscan = off`), Hybrid RRF typo search, adversarial exploit regressions
  - `tests/amplify-sdk-e2e.test.ts` (1/1): real `@aws-amplifygen3/backend-client-js` E2E flow

## 2. Fresh Logged-Out Incognito Chromium Audit — Production & Preview (`2026-12-28`)

Both `https://synthgrove.amplify.app/` (production) and `https://preview-dpso--synthgrove.amplify.app/` (preview) were audited in fresh logged-out incognito Chromium contexts (`1440x900` desktop and `390x844` mobile) with zero cached storage or cookies:

| Check | Production (`https://synthgrove.amplify.app/`) | Preview (`https://preview-dpso--synthgrove.amplify.app/`) |
|---|---|---|
| Console / Page / HTTP >= 400 errors | **0 / 0 / 0** | **0 / 0 / 0** |
| Offline fallback banner | Not shown (live Aurora PG17 active) | Not shown (live Aurora PG17 active) |
| Backend REST & RPC HTTP status | All **200** (`patch_directory`, `atlas_summary`, `find_similar_patches`, `get_patch_tree`, `search_patches`, `record_patch_play`) | All **200** |
| Initial landing (`Analog Horizon` + `Neon Sub Pluck` neighbor) | Loaded (`6,835 ms` cold full load) | Loaded (`7,217 ms` cold full load) |
| Live Groove + Filter Cutoff drag (`0.415 -> 0.87`) + Morph B | Verified | Verified |
| Stereo WAV Loop export (`Midnight Horizon Pad`) | `1,121,444 B` (`RIFF`, 2 ch, `peak=0.743`, `diffLR=0.556`) | `1,121,444 B` (`RIFF`, 2 ch, `peak=0.743`, `diffLR=0.556`) |
| Stereo WAV 1-Shot export (`Midnight Horizon Pad`) | `850,292 B` (`RIFF`, 2 ch, `peak=0.682`, `diffLR=0.503`) | `850,292 B` (`RIFF`, 2 ch, `peak=0.682`, `diffLR=0.503`) |
| Standard MIDI export | `94 B` (`MThd` valid) | `94 B` (`MThd` valid) |
| Patch Tree (`Analog Horizon`, `Glass Spire`, `Tape Ghost`) + `Play Evolution` | Verified | Verified |
| Timbre Atlas typo search (`"rezonant"` -> `Ranked Results (1)`, `Acid Resonant Lead` #1 + semantic `Ranked search results` region) | Verified | Verified |
| Gen 3 Inspector | `AWS Amplify Gen 3 Cloud (PG17)`, on-device vector **`6.1 ms`**, measured RPC **`291.1 ms`**, `15` public patches / `3` root trees / `G2` max gen | `AWS Amplify Gen 3 Cloud (PG17)`, on-device vector **`6.1 ms`**, measured RPC **`107.5 ms`** |
| Desktop `1440px` & Mobile `390px` horizontal overflow | `false` / `false` (`0` card overflows) | `false` / `false` (`0` card overflows) |
