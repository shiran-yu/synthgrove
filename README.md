# SynthGrove

**A tactile browser synthesizer studio with living PostgreSQL `ltree` patch genealogy, browser-rendered `pgvector` acoustic similarity search, real-time A/B morphing + Play Lineage Evolution, and RLS-protected collaborative jam studios — architected for the AWS Amplify Gen 3 Basic Plan ($0/month allowance).**

> Built for the **AWS "Amplify Your Ideas" Competition** (`#personal-expression`) using the official AWS Agent Toolkit `aws-amplify` (`v3`) skill and AWS Amplify Gen 3 (`aws amplifygen3`).
>
> **Live app:** https://synthgrove.amplify.app/ · **Source (MIT):** https://github.com/shiran-yu/synthgrove

| Play and morph | Hear a lineage evolve | Search by sound and typo-tolerant text |
|---|---|---|
| ![Studio](docs/images/studio.png) | ![Patch Tree and Play Evolution](docs/images/lineage.png) | ![Timbre Atlas search](docs/images/atlas.png) |

---

## Why SynthGrove Exists

Target creators — such as solo indie game sound designers and music-technology teachers on locked-down school Chromebooks (illustrative design contexts, not interviewed users) — face three recurring walls when designing and sharing custom synth sounds:

1. **The Plugin Wall:** Sharing an editable synth preset normally requires everyone to own the same DAW and paid VST plugin (often hundreds of dollars per seat). Exporting a `.wav` kills editability; sending a `.fxp` fails on a collaborator's laptop or locked-down school Chromebook.
2. **Patch Amnesia:** Tweaking 25+ synth parameters overwrites intermediate states (`lead_v3_final_REAL.fxp`) with no evolutionary history, no visual diff of what changed, and no way to hear a sound evolve across generations.
3. **Filename-Only Search:** Preset libraries force musicians to click through dozens of opaque filenames instead of searching *by ear* (warmth, brightness, punch, shimmer, grit, space).

**SynthGrove solves all three in one self-contained Amplify Gen 3 web app:**
- **Zero-Login Instant Playground:** Open the URL and play immediately via computer keyboard (`A`–`'`), clickable 1.5-octave (18-key) keyboard, or the 16-step groove sequencer (`Space` transport toggle) with a real-time (`requestAnimationFrame`) phosphor oscilloscope, live ADSR envelope curve, and 48-band FFT analyzer.
- **Living Patch Genealogy (`ltree`) & Play Lineage Evolution:** Every patch carries a PostgreSQL `ltree` ancestry path (`analog_horizon.neon_sub_pluck.acid_resonant_lead`). Inspect perceptually ranked knob deltas from parent to child, fork any sound in 1 click to grow the family tree, or press **Play Evolution (`G0 → G2`)** to morph continuously across generations while the groove plays.
- **Search by Ear On-Device (`pgvector` + Hybrid RRF):** The browser renders a deterministic 1.0 s C4 acoustic probe through Andy Simper's Cytomic Zero-Delay Feedback (ZDF) SVF + Radix-2 FFT (~6 ms warm median, ~21 ms cold first call in Node 22; zero cloud AI inference cost), producing a mean-centered, L2-normalized **32-dimensional acoustic timbre vector** queried against PostgreSQL `pgvector` cosine distance (`<=>`, backed by an HNSW cosine index provisioned for larger libraries; exact scan on the 15-patch starter set) and blended with `tsvector` + `pg_trgm` fuzzy search via **Hybrid Reciprocal Rank Fusion (RRF)**.
- **Real-Time A/B Morphing & Stereo Production Export:** Blend any two patches smoothly (`0%`–`100%`) while the sequencer plays live, freeze hybrids into new forks, and export full-FX **16-bit stereo PCM `.wav`** (Loop or 1-Shot mode — including stereo chorus, analog drive, ping-pong delay, and hall reverb) and **Standard MIDI (`.mid`)** clips directly in the browser.
- **Invite-Gated Collaborative Studios (PostgreSQL RLS + Better Auth):** Create private jam rooms with `GROVE-XXXXXX` invite codes enforced strictly at the database layer via PostgreSQL Row-Level Security and a non-recursive `private.my_studio_ids()` helper.

---

## AWS Amplify Gen 3 Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Browser (React 19 + Vite 8 + Web Audio API + Pure TS Cytomic ZDF Probe) │
│  • 0-login synth rack, 16-step groove, 48-band FFT, ADSR visualizer     │
│  • Real-time A/B Morph + Play Lineage Evolution + Stereo WAV/MIDI       │
│  • On-device 32-D centered pgvector embedding (~6 ms warm, $0 AI)       │
└───────────────────┬─────────────────────────────────────────────────────┘
                    │ @aws-amplifygen3/backend-client-js (HTTPS + JWT)
┌───────────────────▼─────────────────────────────────────────────────────┐
│ AWS Amplify Gen 3 (amplify.jsonc + migrations/*.sql)                    │
│  ├── Static Hosting (dist/ + spa_fallback) + AWS WAF & Shield Standard  │
│  ├── Managed Better Auth (/auth — email + password, session cookies)    │
│  └── PostgREST Data API (/rest, /rest/rpc) ──► Managed PostgreSQL 17    │
│        ├── pgvector (vector(32) + HNSW cosine index)                    │
│        ├── ltree (ancestry paths + leakproof B-tree root_id under RLS)  │
│        ├── pg_trgm + tsvector (Hybrid RRF text/fuzzy + vector search)   │
│        └── Strict RLS + private.my_studio_ids() + RPC-enforced writes   │
└─────────────────────────────────────────────────────────────────────────┘
```

SynthGrove uses **only** AWS Amplify Gen 3 (zero Bedrock, zero external S3 buckets, zero external Lambda/Redis, zero manual CloudFormation/CDK):

| Layer | Technology | Role in SynthGrove |
|---|---|---|
| **Hosting & Security** | Amplify Gen 3 Static Hosting (`dist/` + `"spa_fallback": "/index.html"`) + AWS WAF & Shield Standard | Fast CDN delivery of Vite 8 + React 19 + TypeScript bundle (~148 kB gzipped entry JS; ~198 kB total gzipped JS across 14 code-split chunks + ~9.4 kB gzipped CSS). |
| **Database** | Amplify Gen 3 Managed PostgreSQL 17 (Aurora PostgreSQL) | Stores compact ~2 KB synth patch payloads + mean-centered 32-D `pgvector` embeddings (HNSW cosine index), `ltree` genealogy paths (with B-tree `root_id` lookup under RLS), `tsvector` + `pg_trgm` fuzzy text search, and collaborative studios (`296 kB` measured on live Aurora PG17 for the 15 starter patches including heap and indexes). |
| **Authentication** | Amplify Gen 3 Managed Better Auth (`amplify.jsonc` `backend.auth`) | Email + password sign-up/sign-in with lazy `public.profiles` creation (respecting Amplify Gen 3's no-trigger rule on `auth."user"`). |
| **Data API & SDK** | PostgREST-compatible `/rest` + `/rest/rpc` via `@aws-amplifygen3/backend-client-js` | Five RPCs (`find_similar_patches`, `search_patches`, `get_patch_tree`, `atlas_summary`, `leave_studio`) run `SECURITY INVOKER` directly under RLS; six mutation/counter RPCs (`fork_patch`, `create_root_patch`, `create_studio`, `join_studio_by_code`, `toggle_patch_star`, `record_patch_play`) run narrowly scoped `SECURITY DEFINER` functions with strict `auth.uid()`, studio membership, and `private.is_valid_synth_params()` checks (validating core synth fields and all 16 sequencer steps). Direct REST `INSERT`/`UPDATE` on `patches`, `INSERT`/`DELETE` on `patch_stars`, `INSERT` on `studios`, and `INSERT`/`UPDATE` on `studio_members` are withheld (owners retain column-scoped `UPDATE (name, description)` on `studios`). |
| **Row-Level Security** | Native PostgreSQL RLS + `private.my_studio_ids()` (`SECURITY DEFINER`, `set search_path = ''`) | Enforces public atlas reads, owner-only private drafts, and invite-gated private studio isolation across all 5 `public` tables and `security_invoker = true` views. |

---

## Amplify Basic Plan Alignment ($0/Month Allowance)

Plan allowances below are quoted directly from the [AWS Amplify Pricing page](https://aws.amazon.com/amplify/pricing/):

| Resource | Amplify Basic Plan Allowance | SynthGrove Design Footprint |
|---|---|---|
| Static Hosting & Builds | 5 vCPU-hrs, 400 GB-hrs, 1M requests, 100 GB transfer | Static Vite bundle (~148 kB gzipped entry JS); zero SSR compute on page loads. |
| Managed PG17 + Data API + Better Auth | 100 BCU-hrs/mo, 1 GB DB storage | **Live cloud verified (`2026-12-09` preview deploy; `2026-12-28` live production audit at `https://synthgrove.amplify.app/`):** `PostgreSQL 17.9` (`vector 0.8.1`, `ltree 1.3`, `pg_trgm 1.6`), **`296 kB`** for 15 starter patches, **`0.2011 BCU-hrs`** used across initial migrations + verification, and **`0` findings** from `aws amplifygen3 db lint --env preview --schema public,private --level performance`. Active branches stay running until deleted or paused; on Basic, an unused backend pauses after 7 days of total inactivity across all branches (`aws amplifygen3 backend resume` resumes it) and pauses rather than billing on limit exhaustion. |
| Audio Synthesis, Embeddings & WAV/MIDI Export | 100% Client-Side (Web Audio API + Pure TS DSP) | Zero Bedrock, zero S3, zero external API keys. |

*Full live cloud deployment logs, `app get` telemetry, `db lint (0 rows)`, and 2026-12-28 incognito production & preview audits are archived in `notes/evidence/04-cloud-preview-deploy.md` and `notes/evidence/06-production-live-audit-2026-12-28.md`.*

---

## Running Locally

### Prerequisites
- **Node.js 22.12+** and **npm 10+**
- **AWS CLI v2 (latest)** with `aws amplifygen3` and `aws agent-toolkit` (for Docker local stack or cloud deployment)
- **Docker or Finch** (for `aws amplifygen3 local run`), or **`psql >= 16`** (`--psql` / `AWS_AMPLIFY_PSQL_BIN`) for cloud `db lint` / `db query` without Docker

### Option A — Zero-Docker Local Full-Stack Dev (Recommended Without Docker)
Uses [PGlite](https://pglite.dev) (**PostgreSQL 19.0 compiled to WebAssembly** with `pgvector`, `ltree`, and `pg_trgm`; cloud Amplify Gen 3 target is **PostgreSQL 17**) executing the exact `migrations/*.sql` files behind an Amplify Gen 3-compatible `/auth` + `/rest` dev gateway:

```bash
npm ci
npm run dev:local
```

Open `http://127.0.0.1:5173`. Both the Vite frontend and the local PGlite PostgreSQL backend start together with all **15 curated flagship patches across 3 SoundTrees** seeded from `migrations/`.

### Option B — Official Amplify Gen 3 Local Stack (With Docker or Finch)
```bash
npm ci
aws amplifygen3 local run
```

### Option C — Deploy to Your Own AWS Amplify Basic ($0) Account
```bash
aws agent-toolkit add-skill --skill-name aws-amplify
aws amplifygen3 create --name synthgrove
aws amplifygen3 deploy                 # deploys to preview environment
aws amplifygen3 db lint --env preview --schema public,private --level performance
```

---

## Automated Verification & Tests

```bash
# 1. TypeScript strict check + production Vite build
npm run build

# 2. Unit tests (DSP physics, 32-D vectors [26 rendered-audio + 6 DSP-control], morphing, WAV/MIDI, bounds-clamped Share URLs & remote JSONB sanitization)
#    + 150-patch perturbation-stability & cross-recipe equivalence benchmark (+1.1578 acoustic margin vs -0.1935 raw-parameter baseline) & 215-row PGlite scaling (832 kB total, ~3.96 KB/patch)
#    + PGlite PostgreSQL migration, pgvector, ltree, pg_trgm, multi-user RLS & adversarial exploit regressions
#    + Real @aws-amplifygen3/backend-client-js E2E test suite
npm test

# 3. Verify live backend auth + RLS + studio isolation + anti-exfiltration (local or preview)
AMPLIFY_BACKEND_URL=<url> AMPLIFY_BACKEND_PUBLISHABLE_KEY=<key> \
  CHECK_LOGIN_PASSWORD="<throwaway-password>" npm run check:login

# 4. Headless Chromium 7-beat (12-check) production-bundle E2E & visual audit
npx playwright install chromium
node scripts/e2e-audit.mjs

# 5. Optional: capture anonymous live-app B-roll without creating a test account
npm run capture:demo
```

---

## Honest Limits

No external musician or classroom user study has been completed yet. See [LIMITS.md](LIMITS.md) for current failure modes, the local PGlite PG19 vs cloud Aurora PG17 distinction, and the RLS search-index caveat.

## Project Structure

```text
amplify.jsonc                 # Amplify Gen 3 build, spa_fallback & Better Auth config
.amplifyignore                # Excludes .tools/, tests/, notes/, *.log from cloud source uploads
migrations/                   # Ordered PostgreSQL SQL migrations (pgvector, ltree, pg_trgm, RLS, RPCs, 15 seeded patches)
src/
  audio/
    synthEngine.ts            # Polyphonic Web Audio subtractive+FM synth, analytical ADSR, stereo FX bus & 16-step sequencer
    fingerprint.ts            # Cytomic ZDF SVF acoustic probe, Radix-2 FFT, centered 32-D pgvector embedding, ranked diffs & morpher
    exporters.ts              # Client-side full-FX 16-bit stereo PCM WAV (Loop/1-Shot) & Standard MIDI (SMF Type 0) encoders
    presets.ts                # 15 flagship patches across 3 multi-generation SoundTrees
  lib/backend.ts              # Official @aws-amplifygen3/backend-client-js integration + latency telemetry
  components/                 # Oscilloscope, TimbreRadar, SynthRack, GenealogyTreeView, TimbreAtlasView, StudiosView, Inspector
  types/synth.ts              # Strict TypeScript domain models
scripts/                      # PGlite zero-Docker dev backend, seed generator, check-login.mjs & Playwright E2E audit
tests/                        # Vitest DSP, PostgreSQL migration/RLS/exploit & Amplify SDK E2E suites
```

---

## AI Tools & AWS Agent Toolkit Evidence

SynthGrove was engineered with AI coding assistance guided by the official AWS Agent Toolkit `aws-amplify` skill (`v3`), installed via:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

Install logs and skill-guided engineering evidence are recorded in `notes/evidence/`.

---

## License

MIT License — see [LICENSE](LICENSE).
