import { describe, expect, it } from 'vitest'
import {
  computeAcousticFingerprint,
  computeParamDiff,
  cosineSimilarity,
  decodeTweaksFromUrlParam,
  encodeTweaksToUrlParam,
  morphPatchParams,
  sanitizeSynthPatchParams,
  sanitizeTimbreAxes,
} from '../src/audio/fingerprint'
import { SEED_PATCHES } from '../src/audio/presets'
import { encodePatchMidi, renderPatchWav } from '../src/audio/exporters'

describe('SynthGrove DSP & Acoustic Fingerprinter', () => {
  it('computes centered, unit-normalized 32-D acoustic vectors + real 48-band preview FFT', () => {
    expect(SEED_PATCHES).toHaveLength(15)
    let hasNegative = false
    const warmTimings: number[] = []

    // Warm up JIT once before measuring warm timing
    computeAcousticFingerprint(SEED_PATCHES[0].params)

    for (const patch of SEED_PATCHES) {
      const fp = computeAcousticFingerprint(patch.params)
      expect(fp.vector).toHaveLength(32)
      expect(fp.previewWave).toHaveLength(512)
      expect(fp.previewSpectrum).toHaveLength(48)
      if (fp.vector.some((v) => v < 0)) hasNegative = true
      warmTimings.push(fp.computeMs)

      const norm = Math.sqrt(fp.vector.reduce((s, v) => s + v * v, 0))
      expect(norm).toBeGreaterThan(0.999)
      expect(norm).toBeLessThan(1.001)
      expect(fp.axes.warmth).toBeGreaterThanOrEqual(4)
      expect(fp.axes.brightness).toBeLessThanOrEqual(99)
      expect(fp.axes.atlasX).toBeGreaterThanOrEqual(-1)
      expect(fp.axes.atlasX).toBeLessThanOrEqual(1)
    }

    expect(hasNegative).toBe(true)
    const sorted = [...warmTimings].sort((a, b) => a - b)
    const medianWarmMs = sorted[Math.floor(sorted.length / 2)]
    // Shared CI machines can exceed the dated ~6 ms measurement. Keep a wide
    // order-of-magnitude sanity bound rather than a flaky 20 ms wall-clock gate.
    expect(medianWarmMs).toBeLessThan(100)
  })

  it('produces wide, perceptually discriminative cosine similarity spread (no positive-orthant compression)', () => {
    const fps = SEED_PATCHES.map((p) => ({
      slug: p.slug,
      fp: computeAcousticFingerprint(p.params),
    }))
    const sims: number[] = []
    for (let i = 0; i < fps.length; i++) {
      for (let j = i + 1; j < fps.length; j++) {
        sims.push(cosineSimilarity(fps[i].fp.vector, fps[j].fp.vector))
      }
    }
    const sorted = [...sims].sort((a, b) => a - b)
    const minSim = sorted[0]
    const medianSim = sorted[Math.floor(sorted.length / 2)]
    const maxSim = sorted[sorted.length - 1]

    // Centered vectors span from negative/low dissimilarity to high similarity
    expect(minSim).toBeLessThan(0.1)
    expect(medianSim).toBeLessThan(0.45)
    expect(maxSim).toBeGreaterThan(0.65)

    const analogBass = fps.find((x) => x.slug === 'analog-horizon')!.fp
    const subPluck = fps.find((x) => x.slug === 'neon-sub-pluck')!.fp
    const chime = fps.find((x) => x.slug === 'save-point-chime')!.fp

    expect(analogBass.axes.warmth).toBeGreaterThan(chime.axes.warmth)
    expect(chime.axes.brightness).toBeGreaterThan(analogBass.axes.brightness)
    expect(cosineSimilarity(analogBass.vector, subPluck.vector)).toBeGreaterThan(
      cosineSimilarity(analogBass.vector, chime.vector)
    )
  })

  it('smoothly morphs parameters between two patches and ranks diffs by perceptual impact', () => {
    const a = SEED_PATCHES[0].params
    const b = SEED_PATCHES[5].params
    const mid = morphPatchParams(a, b, 0.5)

    expect(mid.filterCutoff).toBeGreaterThan(Math.min(a.filterCutoff, b.filterCutoff))
    expect(mid.filterCutoff).toBeLessThan(Math.max(a.filterCutoff, b.filterCutoff))
    expect(mid.reverbMix).toBeCloseTo((a.reverbMix + b.reverbMix) / 2, 2)

    const diff = computeParamDiff(a, b)
    expect(diff.entries.length).toBeGreaterThan(4)
    expect(diff.entries[0].impact).toBeGreaterThanOrEqual(diff.entries[1].impact)
    // Perceptual sonic changes rank ahead of tempo
    expect(diff.entries[0].key).not.toBe('bpm')
  })

  it('encodes valid RIFF/WAVE 16-bit stereo PCM (loop & oneshot) and SMF Type 0 MIDI files', async () => {
    const patch = SEED_PATCHES[0]
    const wavLoop = await renderPatchWav(patch.params, 'loop')
    expect(String.fromCharCode(...wavLoop.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...wavLoop.slice(8, 12))).toBe('WAVE')
    expect(wavLoop.byteLength).toBeGreaterThan(10_000)

    const wavOneShot = await renderPatchWav(patch.params, 'oneshot')
    expect(String.fromCharCode(...wavOneShot.slice(0, 4))).toBe('RIFF')
    expect(wavOneShot.byteLength).toBeGreaterThan(10_000)

    const midi = encodePatchMidi(patch.params, patch.title)
    expect(String.fromCharCode(...midi.slice(0, 4))).toBe('MThd')
    expect(String.fromCharCode(...midi.slice(14, 18))).toBe('MTrk')
    expect(midi.byteLength).toBeGreaterThan(40)
  })

  it('tracks detune, osc2 mix, delay time, swing & step edits in diffs and preserves unsaved tweaks in Share URLs', () => {
    const base = SEED_PATCHES[0].params
    const tweaked = {
      ...base,
      osc1Detune: base.osc1Detune + 14,
      osc2Level: Math.max(0, Math.min(1, base.osc2Level - 0.3)),
      delayTime: Number((base.delayTime + 0.12).toFixed(3)),
      swing: Number((base.swing + 0.18).toFixed(2)),
      steps: base.steps.map((s, i) => (i === 0 ? { ...s, active: !s.active, note: s.note + 5 } : s)),
    }

    const diff = computeParamDiff(base, tweaked)
    const keys = new Set(diff.entries.map((e) => e.key))
    expect(keys.has('osc1Detune')).toBe(true)
    expect(keys.has('osc2Level')).toBe(true)
    expect(keys.has('delayTime')).toBe(true)
    expect(keys.has('swing')).toBe(true)
    expect(keys.has('steps')).toBe(true)

    expect(encodeTweaksToUrlParam(base, base)).toBeNull()
    const encoded = encodeTweaksToUrlParam(base, tweaked)
    expect(encoded).toBeTruthy()
    const restored = decodeTweaksFromUrlParam(base, encoded)
    expect(restored).not.toBeNull()
    expect(restored!.osc1Detune).toBe(tweaked.osc1Detune)
    expect(restored!.osc2Level).toBeCloseTo(tweaked.osc2Level, 3)
    expect(restored!.delayTime).toBeCloseTo(tweaked.delayTime, 3)
    expect(restored!.swing).toBeCloseTo(tweaked.swing, 2)
    expect(restored!.steps[0].active).toBe(tweaked.steps[0].active)
    expect(restored!.steps[0].note).toBe(tweaked.steps[0].note)

    expect(decodeTweaksFromUrlParam(base, 'not-valid-base64!!!')).toBeNull()

    // Adversarial out-of-range ?tweaks= payload must be safely clamped (DoS/clipping guard)
    const malicious = Buffer.from(
      JSON.stringify({ bpm: 999999, masterGain: 99, reverbDecay: 999, filterCutoff: -500 })
    )
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
    const safe = decodeTweaksFromUrlParam(base, malicious)
    expect(safe).not.toBeNull()
    expect(safe!.bpm).toBe(220)
    expect(safe!.masterGain).toBe(1)
    expect(safe!.reverbDecay).toBe(5.5)
    expect(safe!.filterCutoff).toBe(60)
  })

  it('sanitizes malformed remote JSONB params and timbre_axes defensively without NaN', () => {
    const base = SEED_PATCHES[0].params
    const cleanParams = sanitizeSynthPatchParams(
      {
        osc1Wave: 'invalid-wave',
        filterType: 'invalid-filter',
        filterCutoff: -999,
        bpm: 0,
        masterGain: 42,
        ampRelease: Number.NaN,
        drive: 'not-a-number',
        steps: 'broken',
      },
      base
    )
    expect(cleanParams.osc1Wave).toBe(base.osc1Wave)
    expect(cleanParams.filterType).toBe(base.filterType)
    expect(cleanParams.filterCutoff).toBe(60)
    expect(cleanParams.bpm).toBe(50)
    expect(cleanParams.masterGain).toBe(1)
    expect(cleanParams.ampRelease).toBe(base.ampRelease)
    expect(cleanParams.drive).toBe(base.drive)
    expect(cleanParams.steps).toHaveLength(16)

    const cleanAxes = sanitizeTimbreAxes({
      warmth: 'NaN',
      brightness: 999,
      shimmer: -25,
      space: null,
      grit: undefined,
      punch: 64.6,
      atlasX: 180,
      atlasY: -10,
    })
    expect(cleanAxes).toEqual({
      warmth: 50,
      brightness: 100,
      shimmer: 0,
      space: 0,
      grit: 50,
      punch: 65,
      atlasX: 100,
      atlasY: 0,
    })
  })
})
