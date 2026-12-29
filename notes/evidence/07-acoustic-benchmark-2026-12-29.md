# Evidence 07: Reproducible 150-Patch Perturbation-Stability, Cross-Recipe Equivalence & 215-Row pgvector Scaling Benchmark (2026-12-29)

- **Captured (UTC):** 2026-12-29T13:44Z
- **Command:** `npm test` (`tests/acoustic-benchmark.test.ts`, 4 test files / 14 tests passing in `4.10 s`)
- **Vector composition (disclosed explicitly):** Each 32-D mean-centered, L2-normalized `pgvector(32)` embedding combines **26 rendered-audio features** (12 quasi-log spectral bands, 4 temporal envelope bands, spectral centroid/rolloff/flatness/flux, crest factor, ZCR, stereo width, and low/mid/air band energy) plus **6 normalized DSP-control cues** (`fmCrystallinity`, `filterResoCue`, `attackSnappiness`, `sustainTail`, `motionDepth`, `gritCue`).
- **Purpose:** Measure perturbation stability across 150 unseen knob variants vs a naive raw-parameter cosine baseline, test cross-recipe acoustic equivalence (where discrete waveforms/FM/filter modes diverge while rendered timbre matches), and measure real PostgreSQL heap + index relation size and `pgvector` HNSW neighbor retrieval at 215 rows (PGlite PG19 WASM mirror executing exact `migrations/*.sql`).

## 1. 150-Patch Perturbation-Stability Retrieval, Raw-Parameter Baseline & Cross-Recipe Equivalence

Deterministic seeded (`0x517cc1b7`) continuous-knob perturbations (10 unseen variants per starter patch across detune ±10 ct, filter cutoff ±18%, resonance ±1.2 Q, drive ±10%, reverb ±10%, delay ±8%, release ±16%, chorus ±10%) compared against a mean-centered, L2-normalized naive raw-parameter baseline, plus 4 structurally distinct cross-recipe patches (warm saw-lowpass vs warm sine-sub; bright FM-bell vs bright saw-bandpass):

```json
{
  "benchmark": "perturbation_150_and_cross_recipe_acoustic",
  "vectorComposition": "26 rendered-audio features + 6 normalized DSP-control cues",
  "queries": 150,
  "acousticRecallAt1": 0.9867,
  "acousticRecallAt3": 1,
  "acousticMrr": 0.9933,
  "acousticMeanIntra": 0.98,
  "acousticMeanInter": 0.3632,
  "acousticSeparationGap": 0.6168,
  "rawParamBaselineRecallAt1": 1,
  "rawParamBaselineGap": 0.6914,
  "crossRecipeAcousticSameTimbre": 0.9072,
  "crossRecipeAcousticDiffTimbre": -0.2506,
  "crossRecipeAcousticMargin": 1.1578,
  "crossRecipeRawParamSameTimbre": 0.4012,
  "crossRecipeRawParamDiffTimbre": 0.5947,
  "crossRecipeRawParamMargin": -0.1935,
  "medianMs": 3.2,
  "p95Ms": 4.4,
  "strictlyMonotonicPairs": "6/10",
  "convergentMorphPairs": "10/10"
}
```

- **150-patch perturbation stability (fixed discrete switches):** On local continuous-knob perturbations, naive raw-parameter cosine naturally scores `100%` Recall@1 (`+0.6914` gap), and the 32-D acoustic fingerprint preserves **`98.67%` Recall@1** (`148/150`), **`100.0%` Recall@3** (`150/150`), **`0.9933` MRR**, and a **`+0.6168`** intra/inter separation gap (`0.9800` vs `0.3632`) at **`3.2 ms` median / `4.4 ms` p95** in Node.
- **Cross-recipe acoustic equivalence (where rendered audio matters):** When two patches reach matching dark-warm vs bright-harmonic output through *different* oscillator waveforms, FM ratios, and filter modes, **naive raw-parameter cosine fails (inverted margin `-0.1935`: same-timbre `0.4012` < opposite-timbre `0.5947`)**, whereas **SynthGrove's 32-D acoustic probe cleanly separates rendered timbre with margin `+1.1578` (`+0.9072` same-timbre vs `-0.2506` opposite-timbre)**.
- **A/B Morph geometry:** **`10/10`** diverse patch pairs converge across `t = 0.25 -> 0.75 -> 1.0` (`6/10` strictly monotonic at every step due to discrete waveform/filter-mode transitions at `t = 0.50`).

## 2. 215-Row PGlite PostgreSQL Storage & HNSW Scaling Benchmark

Inserted 200 deterministic child forks into `public.patches` (total **215 public patches**) and ran `ANALYZE public.patches`:

```json
{
  "benchmark": "pglite_215_row_scaling",
  "rows": 215,
  "totalBytes": 851968,
  "bytesPerPatch": 3963,
  "totalPretty": "832 kB",
  "heapPretty": "352 kB",
  "idxPretty": "392 kB",
  "usesHnswOnDirectOrderBy": true,
  "topNeighbor": {
    "slug": "analog-horizon",
    "similarity": 1
  },
  "rpcReturnedRows": 5
}
```

- **Measured relation size at 215 rows:** **`832 kB` total** (`352 kB` heap + `392 kB` across all indexes + TOAST = **`~3.96 KB/patch`** amortized including indexes).
- **HNSW planner & RPC check under `anon` RLS:** `patches_acoustic_hnsw_idx` confirmed planner-eligible on direct `ORDER BY acoustic_vec <=> ...` (`enable_seqscan = off`), and `public.find_similar_patches()` returned exact top-5 neighbors with `analog-horizon` at `similarity = 1.0`.
