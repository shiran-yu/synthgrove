import type {
  AcousticFingerprint,
  ParamDiffEntry,
  SynthPatchParams,
  TimbreAxes,
  WaveformType,
} from '../types/synth'

const PROBE_SAMPLE_RATE = 16384
const PROBE_DURATION_SEC = 1.0
const PROBE_SAMPLES = PROBE_SAMPLE_RATE * PROBE_DURATION_SEC // 16384 (exact power of 2)
const FFT_SIZE = 2048
const PREVIEW_BAR_COUNT = 48

// Fixed physical reference midpoints & scales for mean-centering the 32 acoustic
// features into [-2.5, +2.5] before L2 normalization so pgvector cosine similarity spans
// a wide, perceptually discriminative range instead of compressing in the positive orthant.
const FEATURE_CENTERS = [
  // 0..11: 12 quasi-log spectral bands (40..8000 Hz)
  0.34, 0.44, 0.56, 0.62, 0.58, 0.50, 0.42, 0.34, 0.26, 0.20, 0.14, 0.10,
  // 12..15: spectral centroid, rolloff, flatness, flux
  0.46, 0.56, 0.14, 0.42,
  // 16..19: 4-slice temporal RMS envelope
  0.65, 0.80, 0.62, 0.34,
  // 20..23: crest, zcr, stereoWidth, lowEnergy
  0.46, 0.24, 0.36, 0.50,
  // 24..27: midEnergy, airEnergy, fmCrystallinity, filterResoCue
  0.46, 0.20, 0.24, 0.24,
  // 28..31: attackSnappiness, sustainTail, motionDepth, gritCue
  0.62, 0.42, 0.36, 0.30,
] as const

const FEATURE_SCALES = [
  0.26, 0.28, 0.28, 0.26, 0.26, 0.26, 0.26, 0.24, 0.22, 0.18, 0.15, 0.12,
  0.22, 0.24, 0.14, 0.22,
  0.28, 0.24, 0.28, 0.28,
  0.22, 0.18, 0.28, 0.24,
  0.24, 0.18, 0.28, 0.26,
  0.30, 0.28, 0.24, 0.24,
] as const

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function sampleWave(type: WaveformType, phase: number): number {
  const p = phase - Math.floor(phase)
  switch (type) {
    case 'sine':
      return Math.sin(2 * Math.PI * p)
    case 'triangle':
      return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25))
    case 'square':
      return p < 0.5 ? 0.85 : -0.85
    case 'sawtooth':
      return 2 * p - 1
  }
}

/**
 * Compute ADSR envelope value at time t (seconds) with gate release at gateOffSec.
 */
function evalAdsr(
  t: number,
  gateOffSec: number,
  attack: number,
  decay: number,
  sustain: number,
  release: number
): number {
  const a = Math.max(0.002, attack)
  const d = Math.max(0.01, decay)
  const r = Math.max(0.02, release)
  if (t < gateOffSec) {
    if (t < a) return t / a
    const td = t - a
    if (td < d) return 1 - (1 - sustain) * (td / d)
    return sustain
  }
  const levelAtOff =
    gateOffSec < a
      ? gateOffSec / a
      : gateOffSec - a < d
        ? 1 - (1 - sustain) * ((gateOffSec - a) / d)
        : sustain
  const tr = t - gateOffSec
  if (tr >= r) return 0
  return levelAtOff * Math.pow(1 - tr / r, 1.5)
}

/**
 * Pure TypeScript stereo probe synthesizer (identical in Browser and Node.js).
 * Renders a deterministic 1.0s probe tone at C4 (261.63 Hz, gate off at 0.55s)
 * through dual oscillators, sub, FM modulation, noise, Cytomic ZDF SVF filter,
 * LFO, waveshaper drive, stereo chorus/delay, and algorithmic shimmer reverb tail.
 */
export function renderAcousticProbe(params: SynthPatchParams): {
  left: Float32Array
  right: Float32Array
  sampleRate: number
} {
  const sr = PROBE_SAMPLE_RATE
  const n = PROBE_SAMPLES
  const left = new Float32Array(n)
  const right = new Float32Array(n)

  const baseFreq = 261.6256 // C4 universal synth reference pitch
  const gateOff = 0.55

  const osc1Mul = Math.pow(2, params.osc1Detune / 1200)
  const osc2Mul = Math.pow(2, (params.osc2Semi * 100 + params.osc2Detune) / 1200)
  const subFreq = baseFreq * 0.5

  let ph1L = 0
  let ph1R = 0
  let ph2L = 0
  let ph2R = 0
  let phSub = 0
  let phFm = 0

  // Deterministic LCG noise so probe is 100% reproducible across browsers & Node
  let rng = 0x13579bdf
  const nextNoise = () => {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0
    return (rng / 0xffffffff) * 2 - 1
  }

  // Cytomic ZDF SVF states (L and R)
  let lowL = 0
  let bandL = 0
  let lowR = 0
  let bandR = 0

  // Stereo ping-pong feedback delay line
  const maxDelaySamples = Math.ceil(sr * 0.85)
  const delayBufL = new Float32Array(maxDelaySamples)
  const delayBufR = new Float32Array(maxDelaySamples)
  const delaySamplesL = clamp(Math.round(params.delayTime * sr), 64, maxDelaySamples - 1)
  const delaySamplesR = clamp(Math.round(params.delayTime * 1.18 * sr), 64, maxDelaySamples - 1)

  // Compact Schroeder-style stereo comb for reverb coloration in probe
  const revLen1 = 1559
  const revLen2 = 2111
  const revBufL = new Float32Array(revLen1)
  const revBufR = new Float32Array(revLen2)
  const revFb = clamp(0.35 + (params.reverbDecay / 5.0) * 0.52, 0.35, 0.88)

  const chorusSpread = params.chorusDepth * 0.008
  const driveAmt = 1 + params.drive * 6.5

  for (let i = 0; i < n; i++) {
    const t = i / sr
    const ampEnv = evalAdsr(
      t,
      gateOff,
      params.ampAttack,
      params.ampDecay,
      params.ampSustain,
      params.ampRelease
    )
    const fltEnv = evalAdsr(
      t,
      gateOff,
      params.fltAttack,
      params.fltDecay,
      params.fltSustain,
      params.ampRelease
    )

    const lfo = Math.sin(2 * Math.PI * params.lfoRate * t)
    const pitchMod =
      params.lfoTarget === 'pitch' ? Math.pow(2, (lfo * params.lfoDepth * 1.2) / 12) : 1
    const fmMod =
      params.lfoTarget === 'fm'
        ? Math.max(0, params.fmIndex * (1 + lfo * params.lfoDepth * 0.7))
        : params.fmIndex
    const cutoffMod =
      params.lfoTarget === 'cutoff' ? lfo * params.lfoDepth * params.filterCutoff * 0.65 : 0

    const fmFreq = baseFreq * params.fmRatio * pitchMod
    phFm += fmFreq / sr
    const fmOffset = Math.sin(2 * Math.PI * phFm) * fmMod

    const f1L = Math.max(20, (baseFreq * osc1Mul * (1 - chorusSpread) + fmOffset) * pitchMod)
    const f1R = Math.max(20, (baseFreq * osc1Mul * (1 + chorusSpread) + fmOffset) * pitchMod)
    const f2L = Math.max(20, baseFreq * osc2Mul * (1 - chorusSpread * 0.7) * pitchMod)
    const f2R = Math.max(20, baseFreq * osc2Mul * (1 + chorusSpread * 0.7) * pitchMod)

    ph1L += f1L / sr
    ph1R += f1R / sr
    ph2L += f2L / sr
    ph2R += f2R / sr
    phSub += (subFreq * pitchMod) / sr

    const noise = nextNoise() * params.noiseLevel * 0.55
    const sub = Math.sin(2 * Math.PI * phSub) * params.subLevel * 0.7

    const sigL =
      sampleWave(params.osc1Wave, ph1L) * params.osc1Level +
      sampleWave(params.osc2Wave, ph2L) * params.osc2Level +
      sub +
      noise
    const sigR =
      sampleWave(params.osc1Wave, ph1R) * params.osc1Level +
      sampleWave(params.osc2Wave, ph2R) * params.osc2Level +
      sub +
      noise

    // Unconditionally stable Cytomic Trapezoidal Zero-Delay Feedback (ZDF) SVF
    const cutoffHz = clamp(
      params.filterCutoff + fltEnv * params.filterEnvAmount + cutoffMod,
      65,
      sr * 0.44
    )
    const g = Math.tan((Math.PI * cutoffHz) / sr)
    const k = 1 / clamp(params.filterResonance, 0.55, 14)
    const a1 = 1 / (1 + g * (g + k))
    const a2 = g * a1
    const a3 = g * a2

    const v3L = sigL - lowL
    const v1L = a1 * bandL + a2 * v3L
    const v2L = lowL + a2 * bandL + a3 * v3L
    bandL = 2 * v1L - bandL
    lowL = 2 * v2L - lowL
    const highL = sigL - k * v1L - v2L

    const v3R = sigR - lowR
    const v1R = a1 * bandR + a2 * v3R
    const v2R = lowR + a2 * bandR + a3 * v3R
    bandR = 2 * v1R - bandR
    lowR = 2 * v2R - lowR
    const highR = sigR - k * v1R - v2R

    let filtL =
      params.filterType === 'lowpass' ? v2L : params.filterType === 'bandpass' ? v1L : highL
    let filtR =
      params.filterType === 'lowpass' ? v2R : params.filterType === 'bandpass' ? v1R : highR

    // Apply Amp ADSR + Soft-clip analog drive
    filtL = Math.tanh(filtL * ampEnv * driveAmt) / Math.tanh(driveAmt)
    filtR = Math.tanh(filtR * ampEnv * driveAmt) / Math.tanh(driveAmt)

    // Stereo ping-pong delay
    const dReadL = delayBufL[(i - delaySamplesL + maxDelaySamples) % maxDelaySamples]
    const dReadR = delayBufR[(i - delaySamplesR + maxDelaySamples) % maxDelaySamples]
    delayBufL[i % maxDelaySamples] = filtL + dReadR * params.delayFeedback
    delayBufR[i % maxDelaySamples] = filtR + dReadL * params.delayFeedback

    const wetDelayL = filtL * (1 - params.delayMix * 0.45) + dReadL * params.delayMix
    const wetDelayR = filtR * (1 - params.delayMix * 0.45) + dReadR * params.delayMix

    // Shimmer reverb comb
    const rIdxL = i % revLen1
    const rIdxR = i % revLen2
    const revOutL = revBufL[rIdxL]
    const revOutR = revBufR[rIdxR]
    revBufL[rIdxL] = wetDelayL + revOutL * revFb
    revBufR[rIdxR] = wetDelayR + revOutR * revFb

    const outL =
      (wetDelayL * (1 - params.reverbMix * 0.4) + revOutL * params.reverbMix * 0.65) *
      params.masterGain
    const outR =
      (wetDelayR * (1 - params.reverbMix * 0.4) + revOutR * params.reverbMix * 0.65) *
      params.masterGain

    left[i] = Math.tanh(outL)
    right[i] = Math.tanh(outR)
  }

  return { left, right, sampleRate: sr }
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT.
 */
function fftMagnitude(signal: Float32Array, offset: number, size: number): Float32Array {
  const re = new Float32Array(size)
  const im = new Float32Array(size)

  for (let i = 0; i < size; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)))
    re[i] = (signal[offset + i] ?? 0) * w
  }

  let j = 0
  for (let i = 0; i < size; i++) {
    if (i < j) {
      const tr = re[i]
      re[i] = re[j]
      re[j] = tr
      const ti = im[i]
      im[i] = im[j]
      im[j] = ti
    }
    let m = size >> 1
    while (m >= 1 && j >= m) {
      j -= m
      m >>= 1
    }
    j += m
  }

  for (let len = 2; len <= size; len <<= 1) {
    const half = len >> 1
    const ang = (-2 * Math.PI) / len
    const wStepRe = Math.cos(ang)
    const wStepIm = Math.sin(ang)
    for (let i = 0; i < size; i += len) {
      let wRe = 1
      let wIm = 0
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k]
        const uIm = im[i + k]
        const vRe = re[i + k + half] * wRe - im[i + k + half] * wIm
        const vIm = re[i + k + half] * wIm + im[i + k + half] * wRe
        re[i + k] = uRe + vRe
        im[i + k] = uIm + vIm
        re[i + k + half] = uRe - vRe
        im[i + k + half] = uIm - vIm
        const nextWRe = wRe * wStepRe - wIm * wStepIm
        wIm = wRe * wStepIm + wIm * wStepRe
        wRe = nextWRe
      }
    }
  }

  const bins = size >> 1
  const mag = new Float32Array(bins)
  for (let i = 0; i < bins; i++) {
    mag[i] = Math.hypot(re[i], im[i]) / bins
  }
  return mag
}

/**
 * Compute deterministic, mean-centered 32-D Acoustic Timbre Vector + 6 Perceptual Axes
 * + 512-sample preview waveform + 48 real FFT preview bars in one single probe pass.
 */
export function computeAcousticFingerprint(params: SynthPatchParams): AcousticFingerprint {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const { left, right, sampleRate } = renderAcousticProbe(params)
  const n = left.length

  const mono = new Float32Array(n)
  let sumSq = 0
  let sumDiffSq = 0
  let peak = 1e-6
  let zcr = 0
  for (let i = 0; i < n; i++) {
    const m = 0.5 * (left[i] + right[i])
    const d = 0.5 * (left[i] - right[i])
    mono[i] = m
    sumSq += m * m
    sumDiffSq += d * d
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]))
    if (a > peak) peak = a
    if (i > 0 && (mono[i] >= 0) !== (mono[i - 1] >= 0)) zcr++
  }
  const rms = Math.sqrt(sumSq / n) + 1e-6
  const stereoWidth = clamp(Math.sqrt(sumDiffSq / n) / rms, 0, 1.5)
  const crestFactor = clamp(peak / rms / 6, 0, 1)
  const zcrNorm = clamp(zcr / n / 0.35, 0, 1)

  // Extract single 512-sample mid-sustain slice for oscilloscope preview (no duplicate probe!)
  // Start near peak energy region so slow-attack pads also show a clear waveform
  const sliceStart = params.ampAttack > 0.45 ? 6144 : 2048
  const previewWave = new Float32Array(512)
  let slicePeak = 1e-4
  for (let i = 0; i < 512; i++) {
    const v = left[sliceStart + i] ?? 0
    previewWave[i] = v
    if (Math.abs(v) > slicePeak) slicePeak = Math.abs(v)
  }
  if (slicePeak < 0.25) {
    const boost = Math.min(3.5, 0.7 / slicePeak)
    for (let i = 0; i < 512; i++) previewWave[i] = clamp(previewWave[i] * boost, -1, 1)
  }

  // Three analysis windows: Attack, Sustain, Tail
  const magAttack = fftMagnitude(mono, 256, FFT_SIZE)
  const magSustain = fftMagnitude(mono, 4096, FFT_SIZE)
  const magTail = fftMagnitude(mono, 10752, FFT_SIZE)

  const bins = magSustain.length
  const avgMag = new Float32Array(bins)
  let totalMag = 1e-9
  let centroidNum = 0
  let flux = 0
  let logGeoSum = 0
  for (let i = 1; i < bins; i++) {
    const v = magAttack[i] * 0.35 + magSustain[i] * 0.5 + magTail[i] * 0.15
    avgMag[i] = v
    totalMag += v
    const freq = (i * sampleRate) / FFT_SIZE
    centroidNum += freq * v
    flux += Math.abs(magSustain[i] - magAttack[i])
    logGeoSum += Math.log(v + 1e-7)
  }

  const spectralCentroidHz = centroidNum / totalMag
  const spectralCentroidNorm = clamp(Math.log2(Math.max(60, spectralCentroidHz) / 60) / 7, 0, 1)

  let cumMag = 0
  let rolloffHz = 60
  for (let i = 1; i < bins; i++) {
    cumMag += avgMag[i]
    if (cumMag >= totalMag * 0.85) {
      rolloffHz = (i * sampleRate) / FFT_SIZE
      break
    }
  }
  const spectralRolloffNorm = clamp(Math.log2(Math.max(80, rolloffHz) / 80) / 7, 0, 1)

  const geoMean = Math.exp(logGeoSum / (bins - 1))
  const arithMean = totalMag / (bins - 1)
  const spectralFlatness = clamp(geoMean / (arithMean + 1e-9), 0, 1)
  const spectralFluxNorm = clamp(flux / totalMag, 0, 2) / 2

  // 48 real log-spaced FFT bars directly from avgMag (honest preview for LPF, BPF, and HPF)
  const previewRaw: number[] = []
  const minFreq = 45
  const maxFreq = sampleRate * 0.48
  for (let b = 0; b < PREVIEW_BAR_COUNT; b++) {
    const f0 = minFreq * Math.pow(maxFreq / minFreq, b / PREVIEW_BAR_COUNT)
    const f1 = minFreq * Math.pow(maxFreq / minFreq, (b + 1) / PREVIEW_BAR_COUNT)
    const iStart = Math.max(1, Math.floor((f0 * FFT_SIZE) / sampleRate))
    const iEnd = Math.min(bins - 1, Math.max(iStart, Math.ceil((f1 * FFT_SIZE) / sampleRate)))
    let sum = 0
    for (let i = iStart; i <= iEnd; i++) sum += avgMag[i]
    previewRaw.push(sum / (iEnd - iStart + 1))
  }
  const maxPrevBar = Math.max(...previewRaw, 1e-6)
  const previewSpectrum = previewRaw.map((v) =>
    Number(clamp(Math.log1p((v / maxPrevBar) * 14) / Math.log(15), 0.03, 1).toFixed(3))
  )

  // 12 quasi-log-spaced spectral energy bands (40 Hz .. 8000 Hz)
  const bandEdges = [40, 85, 150, 240, 380, 600, 950, 1500, 2300, 3400, 5000, 6500, 8000]
  const bands: number[] = []
  for (let b = 0; b < 12; b++) {
    const iStart = Math.max(1, Math.floor((bandEdges[b] * FFT_SIZE) / sampleRate))
    const iEnd = Math.min(bins - 1, Math.ceil((bandEdges[b + 1] * FFT_SIZE) / sampleRate))
    let e = 0
    for (let i = iStart; i <= iEnd; i++) e += avgMag[i] * avgMag[i]
    bands.push(Math.sqrt(e / Math.max(1, iEnd - iStart + 1)))
  }
  const maxBand = Math.max(...bands, 1e-6)
  const normBands = bands.map((v) => clamp(Math.log1p((v / maxBand) * 9) / Math.log(10), 0, 1))

  const sliceRms = (s0: number, s1: number) => {
    let acc = 0
    for (let i = s0; i < s1; i++) acc += mono[i] * mono[i]
    return Math.sqrt(acc / Math.max(1, s1 - s0))
  }
  const envSlices = [
    sliceRms(0, 1638),
    sliceRms(1638, 4915),
    sliceRms(4915, 9011),
    sliceRms(9011, 16384),
  ]
  const maxEnv = Math.max(...envSlices, 1e-6)
  const normEnv = envSlices.map((v) => clamp(v / maxEnv, 0, 1))

  const lowEnergy = (normBands[0] + normBands[1] + normBands[2] + normBands[3]) / 4
  const midEnergy = (normBands[4] + normBands[5] + normBands[6] + normBands[7]) / 4
  const airEnergy = (normBands[8] + normBands[9] + normBands[10] + normBands[11]) / 4

  const fmCrystallinity = clamp(params.fmIndex / 450, 0, 1)
  const filterResoCue = clamp((params.filterResonance - 0.5) / 14, 0, 1)
  const attackSnappiness = clamp(1 - Math.log1p(params.ampAttack * 20) / Math.log(51), 0, 1)
  const sustainTail = clamp((params.ampRelease / 4.0) * 0.55 + params.reverbMix * 0.45, 0, 1)
  const motionDepth = clamp(
    params.lfoDepth * 0.5 + params.chorusDepth * 0.25 + params.delayMix * 0.25,
    0,
    1
  )
  const gritCue = clamp(params.drive * 0.55 + params.noiseLevel * 0.45 + filterResoCue * 0.2, 0, 1)
  const spaceCue = clamp(
    params.reverbMix * 0.55 + params.delayMix * 0.35 + stereoWidth * 0.25,
    0,
    1
  )

  const rawVec: number[] = [
    ...normBands,
    spectralCentroidNorm,
    spectralRolloffNorm,
    spectralFlatness,
    spectralFluxNorm,
    ...normEnv,
    crestFactor,
    zcrNorm,
    clamp(stereoWidth, 0, 1),
    lowEnergy,
    midEnergy,
    airEnergy,
    fmCrystallinity,
    filterResoCue,
    attackSnappiness,
    sustainTail,
    motionDepth,
    gritCue,
  ]

  // Mean-center & standardize each feature into [-2.5, +2.5] before L2 normalization
  // so cosine similarity discriminates cleanly across the entire unit hypersphere.
  const centered = rawVec.map((x, idx) => {
    const safe = Number.isFinite(x) ? x : FEATURE_CENTERS[idx]
    return clamp((safe - FEATURE_CENTERS[idx]) / FEATURE_SCALES[idx], -2.5, 2.5)
  })
  const norm = Math.sqrt(centered.reduce((acc, x) => acc + x * x, 0))
  const vector =
    norm > 1e-6
      ? centered.map((x) => Number((x / norm).toFixed(6)))
      : centered.map((_, i) => (i === 0 ? 1 : 0))

  // 6 Human-readable Timbre Axes (0..100) + 2D Atlas coordinates (-1..1)
  const cutoffNorm = clamp(
    Math.log2(Math.max(80, params.filterCutoff) / 80) / Math.log2(14000 / 80),
    0,
    1
  )
  const warmth = Math.round(
    clamp(
      (lowEnergy * 0.42 +
        (1 - cutoffNorm) * 0.32 +
        (1 - spectralCentroidNorm) * 0.16 +
        params.subLevel * 0.3) *
        100,
      4,
      99
    )
  )
  const brightness = Math.round(
    clamp(
      (spectralCentroidNorm * 0.38 +
        cutoffNorm * 0.34 +
        airEnergy * 0.25 +
        fmCrystallinity * 0.16) *
        100,
      4,
      99
    )
  )
  const punch = Math.round(
    clamp((attackSnappiness * 0.55 + crestFactor * 0.25 + (1 - normEnv[3]) * 0.25) * 100, 4, 99)
  )
  const shimmer = Math.round(
    clamp(
      (fmCrystallinity * 0.4 + params.chorusDepth * 0.35 + airEnergy * 0.3 + motionDepth * 0.2) *
        100,
      4,
      99
    )
  )
  const grit = Math.round(clamp((gritCue * 0.8 + spectralFlatness * 0.25) * 100, 4, 99))
  const space = Math.round(clamp((spaceCue * 0.7 + sustainTail * 0.35) * 100, 4, 99))

  const atlasX = Number(clamp(((brightness - warmth) / 68) * 0.92, -0.95, 0.95).toFixed(3))
  const atlasY = Number(
    clamp(((space + shimmer * 0.5 - punch * 0.95) / 72) * 0.92, -0.95, 0.95).toFixed(3)
  )

  const axes: TimbreAxes = {
    warmth,
    brightness,
    punch,
    shimmer,
    grit,
    space,
    atlasX,
    atlasY,
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return {
    vector,
    axes,
    computeMs: Number(Math.max(0.4, t1 - t0).toFixed(1)),
    peakDb: Number((20 * Math.log10(peak)).toFixed(1)),
    spectralCentroidHz: Math.round(spectralCentroidHz),
    previewWave,
    previewSpectrum,
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb)
  return denom > 0 ? clamp(dot / denom, -1, 1) : 0
}

export function vectorToPgLiteral(vec: number[]): string {
  return `[${vec.map((n) => Number(n.toFixed(6))).join(',')}]`
}

export function parsePgVector(val: string | number[] | undefined): number[] {
  if (!val) return []
  if (Array.isArray(val)) return val.map(Number)
  return val
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n))
}

/**
 * Smoothly interpolate all continuous synth parameters between patch A (t=0) and patch B (t=1).
 */
export function morphPatchParams(
  a: SynthPatchParams,
  b: SynthPatchParams,
  tRaw: number
): SynthPatchParams {
  const t = clamp(tRaw, 0, 1)
  if (t <= 0.001) return a
  if (t >= 0.999) return b

  const logCutoff = Math.exp(
    lerp(Math.log(Math.max(60, a.filterCutoff)), Math.log(Math.max(60, b.filterCutoff)), t)
  )

  return {
    osc1Wave: t < 0.5 ? a.osc1Wave : b.osc1Wave,
    osc1Detune: lerp(a.osc1Detune, b.osc1Detune, t),
    osc1Level: lerp(a.osc1Level, b.osc1Level, t),
    osc2Wave: t < 0.5 ? a.osc2Wave : b.osc2Wave,
    osc2Semi: Math.round(lerp(a.osc2Semi, b.osc2Semi, t)),
    osc2Detune: lerp(a.osc2Detune, b.osc2Detune, t),
    osc2Level: lerp(a.osc2Level, b.osc2Level, t),
    subLevel: lerp(a.subLevel, b.subLevel, t),
    fmIndex: lerp(a.fmIndex, b.fmIndex, t),
    fmRatio: lerp(a.fmRatio, b.fmRatio, t),
    noiseLevel: lerp(a.noiseLevel, b.noiseLevel, t),
    filterType: t < 0.5 ? a.filterType : b.filterType,
    filterCutoff: Math.round(logCutoff),
    filterResonance: Number(lerp(a.filterResonance, b.filterResonance, t).toFixed(2)),
    filterEnvAmount: Math.round(lerp(a.filterEnvAmount, b.filterEnvAmount, t)),
    ampAttack: Number(lerp(a.ampAttack, b.ampAttack, t).toFixed(3)),
    ampDecay: Number(lerp(a.ampDecay, b.ampDecay, t).toFixed(3)),
    ampSustain: Number(lerp(a.ampSustain, b.ampSustain, t).toFixed(2)),
    ampRelease: Number(lerp(a.ampRelease, b.ampRelease, t).toFixed(3)),
    fltAttack: Number(lerp(a.fltAttack, b.fltAttack, t).toFixed(3)),
    fltDecay: Number(lerp(a.fltDecay, b.fltDecay, t).toFixed(3)),
    fltSustain: Number(lerp(a.fltSustain, b.fltSustain, t).toFixed(2)),
    lfoRate: Number(lerp(a.lfoRate, b.lfoRate, t).toFixed(2)),
    lfoDepth: Number(lerp(a.lfoDepth, b.lfoDepth, t).toFixed(2)),
    lfoTarget: t < 0.5 ? a.lfoTarget : b.lfoTarget,
    drive: Number(lerp(a.drive, b.drive, t).toFixed(2)),
    chorusDepth: Number(lerp(a.chorusDepth, b.chorusDepth, t).toFixed(2)),
    delayTime: Number(lerp(a.delayTime, b.delayTime, t).toFixed(3)),
    delayFeedback: Number(lerp(a.delayFeedback, b.delayFeedback, t).toFixed(2)),
    delayMix: Number(lerp(a.delayMix, b.delayMix, t).toFixed(2)),
    reverbDecay: Number(lerp(a.reverbDecay, b.reverbDecay, t).toFixed(2)),
    reverbMix: Number(lerp(a.reverbMix, b.reverbMix, t).toFixed(2)),
    masterGain: Number(lerp(a.masterGain, b.masterGain, t).toFixed(2)),
    bpm: Math.round(lerp(a.bpm, b.bpm, t)),
    swing: Number(lerp(a.swing, b.swing, t).toFixed(2)),
    steps: t < 0.5 ? a.steps : b.steps,
  }
}

interface DiffMeta {
  label: string
  short: string
  unit?: string
  pct?: boolean
  scale: number
  priority: number
}

const DIFF_META: Record<string, DiffMeta> = {
  filterType: { label: 'Filter Mode', short: 'Filter', scale: 1, priority: 1.5 },
  filterCutoff: { label: 'Cutoff', short: 'Cutoff', unit: 'Hz', scale: 1500, priority: 1.45 },
  filterResonance: { label: 'Resonance', short: 'Reso', unit: 'Q', scale: 3.5, priority: 1.4 },
  fmIndex: { label: 'FM Index', short: 'FM', unit: 'Hz', scale: 120, priority: 1.4 },
  ampAttack: { label: 'Attack', short: 'Attack', unit: 's', scale: 0.35, priority: 1.35 },
  reverbMix: { label: 'Reverb', short: 'Reverb', pct: true, scale: 0.25, priority: 1.3 },
  drive: { label: 'Drive', short: 'Drive', pct: true, scale: 0.25, priority: 1.25 },
  osc1Wave: { label: 'Osc 1 Wave', short: 'Osc1', scale: 1, priority: 1.25 },
  osc1Detune: { label: 'Osc 1 Detune', short: 'Detune', unit: 'ct', scale: 18, priority: 0.95 },
  osc2Wave: { label: 'Osc 2 Wave', short: 'Osc2', scale: 1, priority: 1.15 },
  osc2Level: { label: 'Osc 2 Mix', short: 'Osc2Mix', pct: true, scale: 0.3, priority: 1.05 },
  osc2Semi: { label: 'Osc 2 Pitch', short: 'Pitch', unit: 'st', scale: 7, priority: 1.15 },
  chorusDepth: { label: 'Chorus', short: 'Chorus', pct: true, scale: 0.3, priority: 1.15 },
  delayMix: { label: 'Delay', short: 'Delay', pct: true, scale: 0.25, priority: 1.15 },
  delayTime: { label: 'Delay Time', short: 'DlyTime', unit: 's', scale: 0.25, priority: 0.8 },
  ampRelease: { label: 'Release', short: 'Release', unit: 's', scale: 0.9, priority: 1.1 },
  subLevel: { label: 'Sub', short: 'Sub', pct: true, scale: 0.3, priority: 1.05 },
  filterEnvAmount: { label: 'Filter Env', short: 'FltEnv', unit: 'Hz', scale: 1800, priority: 1.05 },
  ampDecay: { label: 'Decay', short: 'Decay', unit: 's', scale: 0.5, priority: 1.0 },
  ampSustain: { label: 'Sustain', short: 'Sustain', pct: true, scale: 0.35, priority: 0.95 },
  lfoDepth: { label: 'LFO Depth', short: 'LFO', pct: true, scale: 0.3, priority: 0.95 },
  lfoRate: { label: 'LFO Rate', short: 'LFO', unit: 'Hz', scale: 3.5, priority: 0.9 },
  lfoTarget: { label: 'LFO Target', short: 'LFO→', scale: 1, priority: 0.9 },
  fmRatio: { label: 'FM Ratio', short: 'FM×', unit: '×', scale: 1.5, priority: 0.9 },
  noiseLevel: { label: 'Noise', short: 'Noise', pct: true, scale: 0.15, priority: 0.9 },
  reverbDecay: { label: 'Reverb Tail', short: 'Tail', unit: 's', scale: 1.5, priority: 0.85 },
  bpm: { label: 'Tempo', short: 'BPM', unit: 'BPM', scale: 30, priority: 0.55 },
  swing: { label: 'Swing', short: 'Swing', pct: true, scale: 0.25, priority: 0.5 },
}

export function formatDiffDelta(key: string, from: string | number, to: string | number): {
  shortText: string
  deltaText: string
  impact: number
} {
  const meta = DIFF_META[key] ?? { label: key, short: key, scale: 1, priority: 0.7 }
  if (typeof from === 'number' && typeof to === 'number') {
    const diff = to - from
    const sign = diff > 0 ? '+' : ''
    let formatted: string
    if (meta.pct) {
      formatted = `${sign}${Math.round(diff * 100)}%`
    } else if (meta.unit === 'Hz' && Math.abs(diff) >= 1000) {
      formatted = `${sign}${(diff / 1000).toFixed(1)} kHz`
    } else if (meta.unit === 'Hz' || meta.unit === 'BPM' || meta.unit === 'st' || meta.unit === 'ct') {
      formatted = `${sign}${Math.round(diff)} ${meta.unit}`
    } else if (meta.unit === 'Q') {
      formatted = `${sign}${diff.toFixed(1)} Q`
    } else if (meta.unit === 's') {
      formatted = `${sign}${diff.toFixed(2)}s`
    } else if (meta.unit === '×') {
      formatted = `${sign}${diff.toFixed(1)}×`
    } else {
      formatted = `${sign}${diff.toFixed(2)}`
    }
    const impact = (Math.abs(diff) / meta.scale) * meta.priority
    return {
      shortText: `${meta.short} ${formatted}`,
      deltaText: formatted,
      impact,
    }
  }
  return {
    shortText: `${meta.short}: ${to}`,
    deltaText: `${from} → ${to}`,
    impact: 1.35 * meta.priority,
  }
}

export function rankDiffEntries(
  diffJson: Record<string, { from: string | number; to: string | number }>
): Array<{ key: string; shortText: string; impact: number }> {
  return Object.entries(diffJson)
    .map(([key, v]) => {
      const f = formatDiffDelta(key, v.from, v.to)
      return { key, shortText: f.shortText, impact: f.impact }
    })
    .sort((a, b) => b.impact - a.impact)
}

export function computeParamDiff(
  parent: SynthPatchParams,
  child: SynthPatchParams
): {
  json: Record<string, { from: string | number; to: string | number }>
  entries: ParamDiffEntry[]
} {
  const json: Record<string, { from: string | number; to: string | number }> = {}
  const entries: ParamDiffEntry[] = []

  for (const key of Object.keys(DIFF_META)) {
    const a = parent[key as keyof SynthPatchParams]
    const b = child[key as keyof SynthPatchParams]
    if (typeof a === 'number' && typeof b === 'number') {
      const diff = b - a
      const threshold =
        key === 'filterCutoff' || key === 'filterEnvAmount'
          ? 35
          : key === 'fmIndex'
            ? 8
            : key === 'bpm' || key === 'osc1Detune'
              ? 1
              : 0.03
      if (Math.abs(diff) >= threshold) {
        const meta = DIFF_META[key]
        const fmt = formatDiffDelta(key, a, b)
        json[key] = { from: Number(a.toFixed(3)), to: Number(b.toFixed(3)) }
        entries.push({
          key,
          label: meta.label,
          from: Number(a.toFixed(3)),
          to: Number(b.toFixed(3)),
          deltaText: fmt.deltaText,
          impact: fmt.impact,
        })
      }
    } else if (typeof a === 'string' && typeof b === 'string' && a !== b) {
      const meta = DIFF_META[key]
      const fmt = formatDiffDelta(key, a, b)
      json[key] = { from: a, to: b }
      entries.push({
        key,
        label: meta.label,
        from: a,
        to: b,
        deltaText: fmt.deltaText,
        impact: fmt.impact,
      })
    }
  }

  // Detect 16-step sequencer edits so pattern changes mark dirty and record in diffs
  const changedSteps = parent.steps.reduce((acc, s, i) => {
    const c = child.steps[i]
    if (!c) return acc
    return s.active !== c.active || s.note !== c.note || s.accent !== c.accent ? acc + 1 : acc
  }, 0)
  if (changedSteps > 0) {
    const fromCount = parent.steps.filter((s) => s.active).length
    const toCount = child.steps.filter((s) => s.active).length
    const fromTag = `${fromCount}/16`
    const toTag = `${toCount}/16 (${changedSteps} Δ)`
    json.steps = { from: fromTag, to: toTag }
    entries.push({
      key: 'steps',
      label: 'Pattern',
      from: fromTag,
      to: toTag,
      deltaText: `${changedSteps} step${changedSteps === 1 ? '' : 's'}`,
      impact: 0.72,
    })
  }

  entries.sort((x, y) => y.impact - x.impact)
  return { json, entries }
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4)
  const bin = atob(padded)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

/**
 * Encode only changed synth parameters relative to a base patch into a compact URL-safe token
 * so zero-login Share URL links preserve unsaved knob & sequencer edits.
 */
export function encodeTweaksToUrlParam(
  base: SynthPatchParams,
  current: SynthPatchParams
): string | null {
  const delta: Record<string, unknown> = {}
  for (const key of Object.keys(base) as Array<keyof SynthPatchParams>) {
    if (key === 'steps') {
      const same =
        base.steps.length === current.steps.length &&
        base.steps.every(
          (s, i) =>
            s.active === current.steps[i].active &&
            s.note === current.steps[i].note &&
            s.accent === current.steps[i].accent &&
            Math.abs(s.velocity - current.steps[i].velocity) < 0.01
        )
      if (!same) {
        delta.steps = current.steps.map((s) => [
          s.active ? 1 : 0,
          s.note,
          s.accent ? 1 : 0,
          Number(s.velocity.toFixed(2)),
        ])
      }
      continue
    }
    const a = base[key]
    const b = current[key]
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 0.0005) delta[key] = Number(b.toFixed(4))
    } else if (a !== b) {
      delta[key] = b
    }
  }
  if (Object.keys(delta).length === 0) return null
  return toBase64Url(JSON.stringify(delta))
}

const VALID_WAVES = new Set(['sawtooth', 'square', 'triangle', 'sine'])
const VALID_FILTERS = new Set(['lowpass', 'bandpass', 'highpass'])
const VALID_LFO = new Set(['cutoff', 'pitch', 'fm'])

const PARAM_BOUNDS: Record<string, [number, number]> = {
  osc1Detune: [-100, 100],
  osc1Level: [0, 1],
  osc2Semi: [-24, 24],
  osc2Detune: [-100, 100],
  osc2Level: [0, 1],
  subLevel: [0, 1],
  noiseLevel: [0, 1],
  fmIndex: [0, 1200],
  fmRatio: [0.25, 12],
  filterCutoff: [60, 18000],
  filterResonance: [0.5, 18],
  filterEnvAmount: [-8000, 8000],
  ampAttack: [0.004, 4],
  ampDecay: [0.02, 4],
  ampSustain: [0, 1],
  ampRelease: [0.03, 6],
  fltAttack: [0.004, 4],
  fltDecay: [0.02, 4],
  fltSustain: [0, 1],
  lfoRate: [0.05, 25],
  lfoDepth: [0, 1],
  drive: [0, 1],
  chorusDepth: [0, 1],
  delayTime: [0.03, 1.2],
  delayFeedback: [0, 0.75],
  delayMix: [0, 1],
  reverbDecay: [0.3, 5.5],
  reverbMix: [0, 1],
  masterGain: [0.05, 1],
  bpm: [50, 220],
  swing: [0, 0.5],
}

export function sanitizeSynthPatchParams(
  raw: unknown,
  fallback: SynthPatchParams
): SynthPatchParams {
  const next: SynthPatchParams = {
    ...fallback,
    steps: fallback.steps.map((s) => ({ ...s })),
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next
  const rec = raw as Record<string, unknown>

  if (Array.isArray(rec.steps) && rec.steps.length === 16) {
    next.steps = rec.steps.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return next.steps[idx]
      const s = item as Record<string, unknown>
      const note = Number(s.note)
      const velocity = Number(s.velocity)
      return {
        active: Boolean(s.active),
        note: Number.isFinite(note) ? Math.max(24, Math.min(96, Math.round(note))) : next.steps[idx].note,
        accent: Boolean(s.accent),
        velocity: Number.isFinite(velocity) ? Math.max(0.05, Math.min(1, velocity)) : next.steps[idx].velocity,
      }
    })
  }

  for (const key of Object.keys(fallback) as Array<keyof SynthPatchParams>) {
    if (key === 'steps') continue
    const val = rec[key]
    const orig = fallback[key]
    if (typeof orig === 'number') {
      const n = typeof val === 'number' ? val : Number(val)
      if (Number.isFinite(n)) {
        const bounds = PARAM_BOUNDS[key]
        const clamped = bounds ? Math.max(bounds[0], Math.min(bounds[1], n)) : n
        ;(next as unknown as Record<string, unknown>)[key] =
          key === 'bpm' || key === 'osc2Semi' ? Math.round(clamped) : clamped
      }
    } else if (typeof orig === 'string' && typeof val === 'string') {
      if ((key === 'osc1Wave' || key === 'osc2Wave') && !VALID_WAVES.has(val)) continue
      if (key === 'filterType' && !VALID_FILTERS.has(val)) continue
      if (key === 'lfoTarget' && !VALID_LFO.has(val)) continue
      ;(next as unknown as Record<string, unknown>)[key] = val
    }
  }
  return next
}

export function sanitizeTimbreAxes(raw: unknown): TimbreAxes {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const clampAxis = (v: unknown, def = 50): number => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : def
  }
  return {
    warmth: clampAxis(rec.warmth),
    brightness: clampAxis(rec.brightness),
    shimmer: clampAxis(rec.shimmer),
    space: clampAxis(rec.space),
    grit: clampAxis(rec.grit),
    punch: clampAxis(rec.punch),
    atlasX: clampAxis(rec.atlasX),
    atlasY: clampAxis(rec.atlasY),
  }
}

export function decodeTweaksFromUrlParam(
  base: SynthPatchParams,
  encoded: string | null
): SynthPatchParams | null {
  if (!encoded || encoded.length > 4096) return null
  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const next: SynthPatchParams = {
      ...base,
      steps: base.steps.map((s) => ({ ...s })),
    }
    for (const [key, val] of Object.entries(parsed)) {
      if (key === 'steps') {
        if (!Array.isArray(val) || val.length !== 16) continue
        next.steps = val.map((item, idx) => {
          if (!Array.isArray(item) || item.length < 4) return next.steps[idx]
          const note = Number(item[1])
          const velocity = Number(item[3])
          return {
            active: Boolean(item[0]),
            note: Number.isFinite(note) ? Math.max(24, Math.min(96, Math.round(note))) : next.steps[idx].note,
            accent: Boolean(item[2]),
            velocity: Number.isFinite(velocity) ? Math.max(0.05, Math.min(1, velocity)) : next.steps[idx].velocity,
          }
        })
        continue
      }
      if (!(key in base)) continue
      const orig = base[key as keyof SynthPatchParams]
      if (typeof orig === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        const bounds = PARAM_BOUNDS[key]
        const clamped = bounds ? Math.max(bounds[0], Math.min(bounds[1], val)) : val
        ;(next as unknown as Record<string, unknown>)[key] =
          key === 'bpm' || key === 'osc2Semi' ? Math.round(clamped) : clamped
      } else if (typeof orig === 'string' && typeof val === 'string') {
        if ((key === 'osc1Wave' || key === 'osc2Wave') && !VALID_WAVES.has(val)) continue
        if (key === 'filterType' && !VALID_FILTERS.has(val)) continue
        if (key === 'lfoTarget' && !VALID_LFO.has(val)) continue
        ;(next as unknown as Record<string, unknown>)[key] = val
      }
    }
    return next
  } catch {
    return null
  }
}
