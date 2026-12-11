# Evidence 03: Local Full-Stack Verification (PGlite PG19 Mirror + Official Amplify Gen 3 SDK + Playwright)

- **Captured (UTC):** 2026-12-09T10:03:05Z (Round 2.5 Hardening & Modularization Pass)
- **App:** SynthGrove (`#personal-expression`)
- **Commit scope:** Hardened SQL migrations (`private.is_valid_synth_params`, column-scoped studio `UPDATE`, `SECURITY INVOKER` `atlas_summary`/`leave_studio`, direct-scalar `vec_hits` in `search_patches`), stereo FX WAV export (Loop + 1-Shot), centered 32-D vectors, Play Lineage Evolution, modularized UI + lazy modals/exporters, accessibility & mobile fixes prior to first cloud `preview` deploy.
- **Local DB Engine Note:** Local automated tests and `npm run dev:local` run `@electric-sql/pglite@0.6.3` (**PostgreSQL 19.0 WASM** with `pgvector`, `ltree`, `pg_trgm`). Cloud AWS Amplify Gen 3 runs **managed Aurora PostgreSQL 17**.

## 1. Production Build & Env Inlining
- `npm run build` (`tsc -b && vite build`): **PASSED (0 TypeScript errors, 326 ms build, 0 Vite chunk-size warnings)**
- Exact measured bundle sizes (`dist/assets/`):
  - Entry JS (`dist/assets/index-*.js`): **469.3 kB raw / ~144 kB gzipped** (`143,911 B`)
  - Total JS across all 14 code-split chunks (lazy `GenealogyTreeView`, `TimbreAtlasView`, `StudiosView`, `ModalsAndInspector`, `exporters` + SDK chunks): **~611.4 kB raw / ~194 kB gzipped** (`193,661 B`)
  - CSS (`dist/assets/index-*.css`): **~51.8 kB raw / ~9.3 kB gzipped** (`9,315 B`)
- Verified `AMPLIFY_BACKEND_URL` inlined cleanly into production `dist/assets/*.js` via `vite.config.ts` `define` (per `aws-amplify/references/backend-page-with-login.md`).

## 2. Automated Vitest Suites (`npm test` — 10/10 Passed in 2.84 s)
1. `tests/audio-engine.test.ts` (4/4):
   - Unit-normalized, mean-centered 32-D acoustic vectors (`||v||_2 = 1.000`, containing both negative and positive components) for all 15 starter patches via Cytomic ZDF SVF + Radix-2 FFT.
   - Measured timing in Node 22: **~6 ms warm median** (`4.8–16.5 ms` warm, `~21 ms` cold first JIT call); asserts warm compute `< 20 ms`.
   - Centered pairwise cosine spread across all 105 patch pairs: **`-0.284` to `0.941` (median `0.401`)**.
   - Continuous A/B morph interpolation, perceptually ranked parent→child parameter diffs, and valid 16-bit stereo PCM `.wav` (`RIFF`/`WAVE`) + SMF Type 0 `.mid` (`MThd`/`MTrk`) binary exports verified.
2. `tests/postgres-migrations.test.ts` (5/5 against PGlite PostgreSQL 19.0 WASM):
   - All 3 Amplify Gen 3 migrations (`20261208205930_*`, `20261208205932_*`, `20261208205934_*`) applied cleanly in order.
   - RLS confirmed enabled (`relrowsecurity = true`) on every `public` table (`profiles`, `studios`, `studio_members`, `patches`, `patch_stars`), zero redundant PK-prefix indexes, and all 5 invoker RPCs (`find_similar_patches`, `search_patches`, `get_patch_tree`, `atlas_summary`, `leave_studio`) confirmed `prosecdef = false`.
   - Verified `EXPLAIN` plans under `anon` RLS: `patches_root_idx` on `get_patch_tree` root lookup and `patches_acoustic_hnsw_idx` on `pgvector` `<=>` cosine ordering.
   - `public.search_patches` verified for typo tolerance (`"rezonant"` → `Acid Resonant Lead`), escaped `%` wildcard (`0` rows), and direct `vec_hits` acoustic browse (`save-point-chime` `> 0.999`).
   - **Adversarial exploit regressions all passing:** direct REST `INSERT`/`UPDATE` on `patches`, `INSERT`/`DELETE` on `patch_stars`, `INSERT` on `studios`, and `UPDATE invite_code` on `studios` all rejected (`42501`); owner `UPDATE (name, description)` on `studios` allowed; zero-vector `NaN` poisoning and null-step `params` crash payload rejected; public and cross-studio fork exfiltration blocked; `atlas_summary()` exposes zero private-patch or private-fork counts; studio owner self-lockout blocked while collaborator `leave_studio` succeeds.
3. `tests/amplify-sdk-e2e.test.ts` (1/1 using real `@aws-amplifygen3/backend-client-js`):
   - Public `anon` read, Better Auth `signUp.email` / `getSession` / `signOut`, `pgvector` RPC, private `fork_patch` RLS isolation, and Collaborative Studio invite-code join verified end to end through the official Amplify Gen 3 JS SDK.

## 3. Official `scripts/check-login.mjs` Local PGlite Run
```text
{
  seededPublic: 15,
  own: 1,
  other: 0,
  anonSeen: 0,
  similarCount: 4,
  treeNodes: 5,
  studioBeforeJoin: 0,
  studioAfterJoin: 1,
  leakBlocked: true
} OK
```

## 4. Headless Chromium 7-Beat (10-Check) Production-Bundle Audit (`scripts/e2e-audit.mjs` — 14 s, 0 Errors)
Command: `PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/playwright" node scripts/e2e-audit.mjs`
- **Beat 1a (1440×900):** Studio loads `Analog Horizon` (`STARTER SEED` badge), 48-band real FFT preview + phosphor scope, live ADSR envelope visualizer, center-origin bipolar faders, 6-axis Timbre Radar, centered bipolar 32-D vector sparkline, wide-spread `pgvector` Sonic Neighbors (`89.6%` Neon Sub Pluck down to `63.6%` Prism Shimmer Arp, labeled `(Seed)`), and live A/B Morph B overlay.
- **Beat 1b (Real Chromium Stereo WAV — Loop & 1-Shot):** Exports `Midnight Horizon Pad` via full-FX `OfflineAudioContext` in both **Loop** (`1095 KB`, `44100 Hz`, `peak=0.743`, `stereoDiff=0.556`) and **1-Shot** (`830 KB`, `44100 Hz`, `peak=0.682`, `stereoDiff=0.503`) modes!
- **Beat 2:** `Patch Tree` renders 5-node hierarchical `ltree` tree with perceptually ranked knob diff pills (`Attack +0.81s`, `Release +1.97s`, `Reverb +46%`, `+14 more`), zero crossing curves, and live **Play Evolution (`G0 → G2`)** sweep verified.
- **Beat 3:** `Timbre Atlas` plots 15 patches in 7 distinct category colors; searching typo `"rezonant"` dims non-matching dots and resolves `Acid Resonant Lead` at #1.
- **Beat 4a & 4b:** Better Auth sign-up persists across full browser reload; committing `E2E Shimmer Fork` writes a new `ltree` generation and updates browser URL to `?patch=e2e-shimmer-fork-*`.
- **Beat 5:** Private RLS Studio created with `GROVE-XXXXXX` invite code and `Delete Studio` / `Leave Studio` controls.
- **Beat 6:** Lazy-loaded `Gen 3` Architecture & Stack Footprint drawer opens, shows local PGlite PG19 telemetry, bipolar 32-D vector, and self-contained stack footprint (zero hardcoded plan prices), and closes cleanly via `Escape`.
- **Beat 7 (390×844 mobile):** Visible `Gen 3` header pill, symmetric mobile hero CTAs, zero document horizontal overflow, and zero internal sequencer card overflow across the 4×4 mobile step grid (`06-studio-mobile.png`, `07-studio-mobile-sequencer.png`).

Screenshots archived locally in `runs/screenshots/` (git-ignored).
