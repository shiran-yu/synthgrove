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

/**
 * Naive raw-parameter baseline vector (normalized continuous knobs + one-hot discrete switches),
 * mean-centered and L2-normalized identically to the 32-D acoustic fingerprint for fair cosine comparison.
 */
function rawParamVector(p: SynthPatchParams): number[] {
  const waves = ['sawtooth', 'square', 'triangle', 'sine']
  const filters = ['lowpass', 'bandpass', 'highpass']
  const lfos = ['cutoff', 'pitch', 'fm']
  const raw = [
    ...waves.map((w) => (p.osc1Wave === w ? 1 : 0)),
    ...waves.map((w) => (p.osc2Wave === w ? 1 : 0)),
    ...filters.map((f) => (p.filterType === f ? 1 : 0)),
    ...lfos.map((t) => (p.lfoTarget === t ? 1 : 0)),
    (p.osc1Detune + 100) / 200,
    p.osc1Level,
    (p.osc2Semi + 24) / 48,
    (p.osc2Detune + 100) / 200,
    p.osc2Level,
    p.subLevel,
    p.noiseLevel,
    p.fmIndex / 1200,
    p.fmRatio / 12,
    Math.log2(Math.max(60, p.filterCutoff) / 60) / Math.log2(18000 / 60),
    p.filterResonance / 18,
    (p.filterEnvAmount + 8000) / 16000,
    p.ampAttack / 4,
    p.ampDecay / 4,
    p.ampSustain,
    p.ampRelease / 6,
    p.fltAttack / 4,
    p.fltDecay / 4,
    p.fltSustain,
    p.lfoRate / 25,
    p.lfoDepth,
    p.drive,
    p.chorusDepth,
    p.delayTime / 1.2,
    p.delayFeedback / 0.75,
    p.delayMix,
    p.reverbDecay / 5.5,
    p.reverbMix,
  ]
  const mean = raw.reduce((a, b) => a + b, 0) / raw.length
  const centered = raw.map((v) => v - mean)
  const norm = Math.hypot(...centered) || 1
  return centered.map((v) => v / norm)
}

describe('Perturbation-Stability, Cross-Recipe Acoustic Retrieval & 215-Row pgvector Scaling Benchmark', () => {
  it('recovers parent patches on 150 perturbed variants, compares against a raw-parameter baseline, and verifies cross-recipe acoustic equivalence', () => {
    const rand = mulberry32(0x517cc1b7)
    // Warm JIT
    computeAcousticFingerprint(SEED_PATCHES[0].params)

    const seedFps = SEED_PATCHES.map((p) => ({
      id: p.id,
      slug: p.slug,
      params: p.params,
      vec: computeAcousticFingerprint(p.params).vector,
      rawVec: rawParamVector(p.params),
    }))

    let top1 = 0
    let top3 = 0
    let mrrSum = 0
    let intraSimSum = 0
    let interSimSum = 0
    let interCount = 0

    let rawTop1 = 0
    let rawIntraSum = 0
    let rawInterSum = 0
    let rawInterCount = 0
    const timings: number[] = []

    const perSeed = 10
    for (const seed of seedFps) {
      for (let k = 0; k < perSeed; k++) {
        const tweaked = perturbParams(seed.params, rand)
        const fp = computeAcousticFingerprint(tweaked)
        const rVec = rawParamVector(tweaked)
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

        const rawRanked = seedFps
          .map((cand) => ({
            id: cand.id,
            sim: cosineSimilarity(rVec, cand.rawVec),
          }))
          .sort((a, b) => b.sim - a.sim)
        if (rawRanked[0].id === seed.id) rawTop1++
        for (const r of rawRanked) {
          if (r.id === seed.id) rawIntraSum += r.sim
          else {
            rawInterSum += r.sim
            rawInterCount++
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
    const rawRecall1 = rawTop1 / totalQueries
    const rawGap = rawIntraSum / totalQueries - rawInterSum / rawInterCount
    const sortedMs = [...timings].sort((a, b) => a - b)
    const medianMs = sortedMs[Math.floor(sortedMs.length / 2)]
    const p95Ms = sortedMs[Math.floor(sortedMs.length * 0.95)]

    // Cross-recipe acoustic equivalence test:
    // Compare structurally distinct synthesis recipes that yield matching dark-warm vs bright-harmonic
    // rendered audio. Raw-parameter cosine fails to separate cross-recipe acoustic equivalence as cleanly
    // because discrete waveform/oscillator/FM switches diverge.
    const base = SEED_PATCHES[0].params
    const warmSawLowpass: SynthPatchParams = {
      ...base,
      osc1Wave: 'sawtooth',
      osc2Wave: 'triangle',
      osc1Level: 0.9,
      osc2Level: 0.4,
      subLevel: 0.85,
      fmIndex: 0,
      filterType: 'lowpass',
      filterCutoff: 340,
      filterResonance: 1.4,
      filterEnvAmount: 300,
      drive: 0.1,
      reverbMix: 0.15,
    }
    const warmSineSub: SynthPatchParams = {
      ...base,
      osc1Wave: 'sine',
      osc2Wave: 'square',
      osc1Level: 0.4,
      osc2Level: 0.25,
      osc2Semi: -12,
      subLevel: 0.95,
      fmIndex: 25,
      fmRatio: 1,
      filterType: 'lowpass',
      filterCutoff: 420,
      filterResonance: 1.1,
      filterEnvAmount: 200,
      drive: 0.08,
      reverbMix: 0.18,
    }
    const brightFmBell: SynthPatchParams = {
      ...base,
      osc1Wave: 'sine',
      osc2Wave: 'square',
      osc1Level: 0.7,
      osc2Level: 0.65,
      osc2Semi: 12,
      subLevel: 0.0,
      noiseLevel: 0.18,
      fmIndex: 520,
      fmRatio: 3.5,
      filterType: 'highpass',
      filterCutoff: 2800,
      filterResonance: 4.5,
      filterEnvAmount: 3200,
      drive: 0.45,
      reverbMix: 0.3,
    }
    const brightSawLead: SynthPatchParams = {
      ...base,
      osc1Wave: 'sawtooth',
      osc2Wave: 'triangle',
      osc1Level: 0.85,
      osc2Level: 0.55,
      osc2Semi: 7,
      subLevel: 0.0,
      noiseLevel: 0.12,
      fmIndex: 140,
      fmRatio: 2.0,
      filterType: 'bandpass',
      filterCutoff: 3600,
      filterResonance: 5.0,
      filterEnvAmount: 2800,
      drive: 0.55,
      reverbMix: 0.25,
    }

    const fpWarmA = computeAcousticFingerprint(warmSawLowpass).vector
    const fpWarmB = computeAcousticFingerprint(warmSineSub).vector
    const fpBrightA = computeAcousticFingerprint(brightFmBell).vector
    const fpBrightB = computeAcousticFingerprint(brightSawLead).vector

    const acousticSameTimbre =
      0.5 * (cosineSimilarity(fpWarmA, fpWarmB) + cosineSimilarity(fpBrightA, fpBrightB))
    const acousticDiffTimbre =
      0.5 * (cosineSimilarity(fpWarmA, fpBrightB) + cosineSimilarity(fpWarmB, fpBrightA))

    const rawWarmA = rawParamVector(warmSawLowpass)
    const rawWarmB = rawParamVector(warmSineSub)
    const rawBrightA = rawParamVector(brightFmBell)
    const rawBrightB = rawParamVector(brightSawLead)

    const rawSameTimbre =
      0.5 * (cosineSimilarity(rawWarmA, rawWarmB) + cosineSimilarity(rawBrightA, rawBrightB))
    const rawDiffTimbre =
      0.5 * (cosineSimilarity(rawWarmA, rawBrightB) + cosineSimilarity(rawWarmB, rawBrightA))

    // Verify A/B morph acoustic progression across 10 diverse pairs:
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
        benchmark: 'perturbation_150_and_cross_recipe_acoustic',
        vectorComposition: '26 rendered-audio features + 6 normalized DSP-control cues',
        queries: totalQueries,
        acousticRecallAt1: Number(recall1.toFixed(4)),
        acousticRecallAt3: Number(recall3.toFixed(4)),
        acousticMrr: Number(mrr.toFixed(4)),
        acousticMeanIntra: Number(meanIntra.toFixed(4)),
        acousticMeanInter: Number(meanInter.toFixed(4)),
        acousticSeparationGap: Number((meanIntra - meanInter).toFixed(4)),
        rawParamBaselineRecallAt1: Number(rawRecall1.toFixed(4)),
        rawParamBaselineGap: Number(rawGap.toFixed(4)),
        crossRecipeAcousticSameTimbre: Number(acousticSameTimbre.toFixed(4)),
        crossRecipeAcousticDiffTimbre: Number(acousticDiffTimbre.toFixed(4)),
        crossRecipeAcousticMargin: Number((acousticSameTimbre - acousticDiffTimbre).toFixed(4)),
        crossRecipeRawParamSameTimbre: Number(rawSameTimbre.toFixed(4)),
        crossRecipeRawParamDiffTimbre: Number(rawDiffTimbre.toFixed(4)),
        crossRecipeRawParamMargin: Number((rawSameTimbre - rawDiffTimbre).toFixed(4)),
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
    // On cross-recipe pairs (different waveforms/oscillators, matching rendered acoustic character),
    // the 32-D acoustic fingerprint must separate same-timbre from opposite-timbre more strongly
    // than naive raw-parameter cosine.
    expect(acousticSameTimbre - acousticDiffTimbre).toBeGreaterThan(rawSameTimbre - rawDiffTimbre)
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
        usesHnswOnDirectOrderBy: planText.includes('patches_acoustic_hnsw_idx'),
        topNeighbor: simRes.rows[0],
        rpcReturnedRows: simRes.rows.length,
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
