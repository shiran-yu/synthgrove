# Evidence 07: Reproducible 150-Patch OOD Acoustic Retrieval & 215-Row pgvector Scaling Benchmark (2026-12-29)

- **Captured (UTC):** 2026-12-29T04:56Z
- **Command:** `npm test` (`tests/acoustic-benchmark.test.ts`, 4 test files / 13 tests passing in `4.97 s`)
- **Purpose:** Validate on-device 32-D acoustic timbre retrieval beyond the 15 starter seed patches and measure real PostgreSQL heap + index relation size and `pgvector` HNSW neighbor retrieval at 215 rows (PGlite PG19 WASM mirror executing exact `migrations/*.sql`).

## 1. Out-of-Distribution (OOD) 150-Patch Perturbation & Morph Geometry Benchmark

Deterministic seeded (`0x517cc1b7`) realistic knob perturbations (10 unseen variants per starter patch across detune ±10 ct, filter cutoff ±18%, resonance ±1.2 Q, drive ±10%, reverb ±10%, delay ±8%, release ±16%, chorus ±10%):

```json
{
  "benchmark": "ood_150_acoustic_retrieval",
  "queries": 150,
  "recallAt1": 0.9867,
  "recallAt3": 1,
  "mrr": 0.9933,
  "meanIntraCosine": 0.98,
  "meanInterCosine": 0.3632,
  "separationGap": 0.6168,
  "medianMs": 3.6,
  "p95Ms": 5.7,
  "strictlyMonotonicPairs": "6/10",
  "convergentMorphPairs": "10/10"
}
```

- **Parent recovery on 150 unseen synths:** **`98.67%` Recall@1** (`148/150`), **`100.0%` Recall@3** (`150/150`), **`0.9933` MRR**.
- **Cosine separation:** Mean intra-family similarity **`0.9800`** vs mean inter-family similarity **`0.3632`** (gap **`+0.6168`**).
- **On-device latency:** **`3.6 ms` median**, **`5.7 ms` p95** in Node.
- **A/B Morph geometry:** **`10/10`** diverse patch pairs converge monotonically across `t = 0.25 -> 0.75 -> 1.0` (`6/10` strictly monotonic at every step due to discrete waveform/filter-mode transitions at `t = 0.50`).

## 2. 215-Row PGlite PostgreSQL Storage & HNSW Scaling Benchmark

Inserted 200 deterministic unseen child forks into `public.patches` (total **215 public patches**) and ran `ANALYZE public.patches`:

```json
{
  "benchmark": "pglite_215_row_scaling",
  "rows": 215,
  "totalBytes": 851968,
  "bytesPerPatch": 3963,
  "totalPretty": "832 kB",
  "heapPretty": "352 kB",
  "idxPretty": "392 kB",
  "usesHnsw": true,
  "topNeighbor": {
    "slug": "analog-horizon",
    "similarity": 1
  }
}
```

- **Measured relation size at 215 rows:** **`832 kB` total** (`352 kB` heap + `392 kB` across all indexes + TOAST = **`~3.96 KB/patch`** amortized including indexes).
- **HNSW planner & RPC check under `anon` RLS:** `patches_acoustic_hnsw_idx` confirmed planner-eligible (`enable_seqscan = off`), and `public.find_similar_patches()` returned exact top-5 neighbors with `analog-horizon` at `similarity = 1.0`.
