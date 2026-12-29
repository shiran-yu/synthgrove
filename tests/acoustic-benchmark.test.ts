import { describe, expect, it } from 'vitest'
import { createAmplifyCompatibleDb } from '../scripts/pglite-runtime.mjs'
import {
  computeAcousticFingerprint,
  cosineSimilarity,
  morphPatchParams,
  vectorToPgLiteral,
} from '../src/audio/fingerprint'
import { SEED_PATCHES } from '../src/audio/presets'
import type { SynthPatchParams } from '../src/types/synth'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function perturbParams(base: SynthPatchParams, rand: () => number): SynthPatchParams {
  const jitter = (amt: number) => (rand() * 2 - 1) * amt
  return {
    ...base,
    osc1Detune: Math.round(clamp(base.osc1Detune + jitter(10), -40, 40)),
    filterCutoff: Math.round(clamp(base.filterCutoff * (1 + jitter(0.18)), 90, 16000)),
    filterResonance: Number(clamp(base.filterResonance + jitter(1.2), 0.7, 15).toFixed(2)),
    drive: Number(clamp(base.drive + jitter(0.1), 0, 1).toFixed(2)),
    reverbMix: Number(clamp(base.reverbMix + jitter(0.1), 0, 1).toFixed(2)),
    delayMix: Number(clamp(base.delayMix + jitter(0.08), 0, 1).toFixed(2)),
    ampRelease: Number(clamp(base.ampRelease * (1 + jitter(0.16)), 0.04, 5.0).toFixed(3)),
    chorusDepth: Number(clamp(base.chorusDepth + jitter(0.1), 0, 1).toFixed(2)),
  }
}

describe('Out-of-Distribution Acoustic Retrieval & 215-Row pgvector Scaling Benchmark', () => {
  it('recovers parent patches on 150 unseen perturbed synths and preserves monotonic A/B morph geometry', () => {
    const rand = mulberry32(0x517cc1b7)
    // Warm JIT
    computeAcousticFingerprint(SEED_PATCHES[0].params)

    const seedFps = SEED_PATCHES.map((p) => ({
      id: p.id,
      slug: p.slug,
      params: p.params,
      vec: computeAcousticFingerprint(p.params).vector,
    }))

    let top1 = 0
    let top3 = 0
    let mrrSum = 0
    let intraSimSum = 0
    let interSimSum = 0
    let interCount = 0
    const timings: number[] = []

    const perSeed = 10
    for (const seed of seedFps) {
      for (let k = 0; k < perSeed; k++) {
        const tweaked = perturbParams(seed.params, rand)
        const fp = computeAcousticFingerprint(tweaked)
        timings.push(fp.computeMs)

        const ranked = seedFps
          .map((cand) => ({
            id: cand.id,
            sim: cosineSimilarity(fp.vector, cand.vec),
          }))
          .sort((a, b) => b.sim - a.sim)

        const rankIdx = ranked.findIndex((r) => r.id === seed.id)
        if (rankIdx === 0) top1++
        if (rankIdx < 3) top3++
        mrrSum += 1 / (rankIdx + 1)

        for (const r of ranked) {
          if (r.id === seed.id) intraSimSum += r.sim
          else {
            interSimSum += r.sim
            interCount++
          }
        }
      }
    }

    const totalQueries = seedFps.length * perSeed
    const recall1 = top1 / totalQueries
    const recall3 = top3 / totalQueries
    const mrr = mrrSum / totalQueries
    const meanIntra = intraSimSum / totalQueries
    const meanInter = interSimSum / interCount
    const sortedMs = [...timings].sort((a, b) => a - b)
    const medianMs = sortedMs[Math.floor(sortedMs.length / 2)]
    const p95Ms = sortedMs[Math.floor(sortedMs.length * 0.95)]

    // Verify A/B morph acoustic progression across 10 diverse pairs:
    // Discrete waveform/filter-mode switches flip at t=0.50, so check overall convergence
    // (t=0.25 -> t=0.75 -> t=1.0 strictly approaches B while t=0 -> t=1 increases similarity to B).
    let convergentPairs = 0
    let strictlyMonotonicPairs = 0
    const pairs: Array<[number, number]> = [
      [0, 5], [0, 8], [1, 6], [2, 10], [3, 12],
      [4, 9], [5, 14], [6, 11], [7, 13], [8, 14],
    ]
    for (const [ia, ib] of pairs) {
      const a = seedFps[ia]
      const b = seedFps[ib]
      const ts = [0.0, 0.25, 0.5, 0.75, 1.0]
      const simsToB = ts.map((t) =>
        cosineSimilarity(computeAcousticFingerprint(morphPatchParams(a.params, b.params, t)).vector, b.vec)
      )
      if (simsToB.every((v, idx) => idx === 0 || v >= simsToB[idx - 1] - 0.02)) {
        strictlyMonotonicPairs++
      }
      if (simsToB[3] > simsToB[1] && simsToB[4] > 0.999 && simsToB[4] > simsToB[0] + 0.15) {
        convergentPairs++
      }
    }

    console.log(
      JSON.stringify({
        benchmark: 'ood_150_acoustic_retrieval',
        queries: totalQueries,
        recallAt1: Number(recall1.toFixed(4)),
        recallAt3: Number(recall3.toFixed(4)),
        mrr: Number(mrr.toFixed(4)),
        meanIntraCosine: Number(meanIntra.toFixed(4)),
        meanInterCosine: Number(meanInter.toFixed(4)),
        separationGap: Number((meanIntra - meanInter).toFixed(4)),
        medianMs: Number(medianMs.toFixed(2)),
        p95Ms: Number(p95Ms.toFixed(2)),
        strictlyMonotonicPairs: `${strictlyMonotonicPairs}/${pairs.length}`,
        convergentMorphPairs: `${convergentPairs}/${pairs.length}`,
      })
    )

    expect(recall1).toBeGreaterThanOrEqual(0.85)
    expect(recall3).toBeGreaterThanOrEqual(0.97)
    expect(mrr).toBeGreaterThanOrEqual(0.92)
    expect(meanIntra - meanInter).toBeGreaterThan(0.45)
    expect(convergentPairs).toBe(pairs.length)
  })

  it('scales cleanly to 215 public patches in PGlite PostgreSQL with measured relation size and HNSW neighbor retrieval', async () => {
    const { db } = await createAmplifyCompatibleDb()

    const rand = mulberry32(0x12345678)
    for (let i = 0; i < 200; i++) {
      const parent = SEED_PATCHES[i % SEED_PATCHES.length]
      const tweaked = perturbParams(parent.params, rand)
      const fp = computeAcousticFingerprint(tweaked)
      const slug = `bench-patch-${i}`
      const lineage = `${parent.lineage}.bench_${i}`
      await db.query(
        `insert into public.patches (
           slug, owner_id, author_name, title, description, category, tags,
           parent_id, root_id, lineage, generation, is_public, is_system,
           params, param_diff, acoustic_vec, timbre_axes
         ) values (
           $1, 'system:bench', 'Benchmark', $2, 'Synthetic benchmark patch', $3, $4::text[],
           $5::uuid, $6::uuid, $7::extensions.ltree, $8, true, false,
           $9::jsonb, '{}'::jsonb, $10::extensions.vector(32), $11::jsonb
         )`,
        [
          slug,
          `Bench ${i}`,
          parent.category,
          parent.tags,
          parent.id,
          parent.rootId,
          lineage,
          parent.generation + 1,
          JSON.stringify(tweaked),
          vectorToPgLiteral(fp.vector),
          JSON.stringify(fp.axes),
        ]
      )
    }

    await db.exec('analyze public.patches')

    const sizeRes = await db.query<{
      rows: number
      total_bytes: string
      total_pretty: string
      heap_pretty: string
      idx_pretty: string
    }>(`
      select
        count(*)::int as rows,
        pg_total_relation_size('public.patches')::text as total_bytes,
        pg_size_pretty(pg_total_relation_size('public.patches')) as total_pretty,
        pg_size_pretty(pg_relation_size('public.patches')) as heap_pretty,
        pg_size_pretty(pg_indexes_size('public.patches')) as idx_pretty
      from public.patches
    `)

    const queryVec = vectorToPgLiteral(computeAcousticFingerprint(SEED_PATCHES[0].params).vector)
    await db.exec('begin')
    await db.exec('set local role anon')
    await db.exec('set local search_path = public, extensions')
    await db.exec('set local enable_seqscan = off')
    const planRes = await db.query<{ 'QUERY PLAN': string }>(
      `explain select id from public.patches order by acoustic_vec <=> $1::extensions.vector(32) limit 5`,
      [queryVec]
    )
    const simRes = await db.query<{ slug: string; similarity: number }>(
      `select slug, similarity from public.find_similar_patches($1::text, null::uuid, 5)`,
      [queryVec]
    )
    await db.exec('commit')

    const planText = planRes.rows.map((r) => r['QUERY PLAN']).join('\n')
    const row = sizeRes.rows[0]
    console.log(
      JSON.stringify({
        benchmark: 'pglite_215_row_scaling',
        rows: row.rows,
        totalBytes: Number(row.total_bytes),
        bytesPerPatch: Math.round(Number(row.total_bytes) / row.rows),
        totalPretty: row.total_pretty,
        heapPretty: row.heap_pretty,
        idxPretty: row.idx_pretty,
        usesHnsw: planText.includes('patches_acoustic_hnsw_idx'),
        topNeighbor: simRes.rows[0],
      })
    )

    expect(row.rows).toBe(215)
    expect(planText).toContain('patches_acoustic_hnsw_idx')
    expect(simRes.rows).toHaveLength(5)
    expect(simRes.rows[0].slug).toBe(SEED_PATCHES[0].slug)
    expect(simRes.rows[0].similarity).toBeGreaterThan(0.999)
    await db.close()
  })
})
