import type { SynthPatchParams } from '../types/synth'
import { renderAcousticProbe } from './fingerprint'
import {
  createDriveCurve,
  createImpulseResponse,
  createNoiseBuffer,
  midiToFreq,
} from './synthEngine'

export type WavExportMode = 'loop' | 'oneshot'

/**
 * Encode stereo Float32 PCM buffers into a standard 16-bit PCM WAV binary.
 */
export function encodeWavPcm16(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numChannels = 2
  const numFrames = Math.min(left.length, right.length)
  const bytesPerSample = 2
  const blockAlign = numChannels * bytesPerSample
  const dataSize = numFrames * blockAlign
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]))
    const r = Math.max(-1, Math.min(1, right[i]))
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true)
    offset += 2
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true)
    offset += 2
  }

  return new Uint8Array(buffer)
}

function scheduleOfflineEnvelope(
  gainParam: AudioParam,
  t0: number,
  gate: number,
  atk: number,
  dec: number,
  peak: number,
  sus: number,
  rel: number
): void {
  const gateEnd = t0 + Math.max(0.04, gate)
  const atkEnd = t0 + atk
  const decEnd = atkEnd + dec
  gainParam.setValueAtTime(0.0001, t0)
  if (gateEnd <= atkEnd) {
    const lvl = Math.max(0.0005, 0.0001 + (peak - 0.0001) * ((gateEnd - t0) / atk))
    gainParam.linearRampToValueAtTime(lvl, gateEnd)
    gainParam.exponentialRampToValueAtTime(0.0001, gateEnd + rel)
  } else if (gateEnd <= decEnd) {
    const ratio = (gateEnd - atkEnd) / dec
    const lvl = Math.max(0.0005, peak * Math.pow(sus / Math.max(0.0005, peak), ratio))
    gainParam.linearRampToValueAtTime(peak, atkEnd)
    gainParam.exponentialRampToValueAtTime(lvl, gateEnd)
    gainParam.exponentialRampToValueAtTime(0.0001, gateEnd + rel)
  } else {
    gainParam.linearRampToValueAtTime(peak, atkEnd)
    gainParam.exponentialRampToValueAtTime(sus, decEnd)
    gainParam.setValueAtTime(sus, gateEnd)
    gainParam.exponentialRampToValueAtTime(0.0001, gateEnd + rel)
  }
}

/**
 * Render a true stereo 16-bit 44.1 kHz WAV export matching the live SynthEngine FX rack
 * (dual oscillators, stereo chorus pan spread, sub, FM, noise, LFO, analog drive,
 * ping-pong stereo delay, and algorithmic stereo convolver reverb).
 * Supports both 'loop' (16-step sequence) and 'oneshot' (single game-SFX/instrument note).
 */
export async function renderPatchWav(
  params: SynthPatchParams,
  mode: WavExportMode = 'loop'
): Promise<Uint8Array> {
  const sampleRate = 44100
  const hasSteps = params.steps.some((s) => s.active)

  if (typeof OfflineAudioContext !== 'undefined') {
    const stepDur = 60 / Math.max(50, params.bpm) / 4
    const tail = Math.min(3.5, Math.max(0.7, params.ampRelease + params.reverbMix * params.reverbDecay * 0.5))
    const bodySec =
      mode === 'oneshot' || !hasSteps
        ? Math.max(0.75, Math.min(1.6, params.ampAttack + 0.5))
        : stepDur * 16
    const totalSec = bodySec + tail
    const ctx = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate)

    const noiseBuffer = createNoiseBuffer(ctx)

    // Full Stereo FX Rack matching SynthEngine
    const voiceSum = ctx.createGain()
    voiceSum.gain.value = 0.55

    const driveNode = ctx.createWaveShaper()
    driveNode.curve = createDriveCurve(params.drive)
    driveNode.oversample = '2x'

    const dryGain = ctx.createGain()
    dryGain.gain.value = 1 - params.reverbMix * 0.25

    const delayL = ctx.createDelay(1.5)
    const delayR = ctx.createDelay(1.5)
    delayL.delayTime.value = Math.max(0.03, params.delayTime)
    delayR.delayTime.value = Math.max(0.04, params.delayTime * 1.18)

    const delayFbL = ctx.createGain()
    const delayFbR = ctx.createGain()
    const fb = Math.min(0.75, Math.max(0, params.delayFeedback))
    delayFbL.gain.value = fb
    delayFbR.gain.value = fb * 0.92

    const delayMerger = ctx.createChannelMerger(2)
    const delayWet = ctx.createGain()
    delayWet.gain.value = params.delayMix * 0.8

    const reverbNode = ctx.createConvolver()
    reverbNode.buffer = createImpulseResponse(ctx, params.reverbDecay)
    const reverbWet = ctx.createGain()
    reverbWet.gain.value = params.reverbMix * 0.85

    const masterGain = ctx.createGain()
    masterGain.gain.value = params.masterGain * 0.85

    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -3
    limiter.knee.value = 6
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.12

    voiceSum.connect(driveNode)
    driveNode.connect(dryGain)
    dryGain.connect(masterGain)

    driveNode.connect(delayL)
    delayL.connect(delayFbL)
    delayFbL.connect(delayR)
    delayR.connect(delayFbR)
    delayFbR.connect(delayL)
    delayL.connect(delayMerger, 0, 0)
    delayR.connect(delayMerger, 0, 1)
    delayMerger.connect(delayWet)
    delayWet.connect(masterGain)

    driveNode.connect(reverbNode)
    reverbNode.connect(reverbWet)
    reverbWet.connect(masterGain)

    masterGain.connect(limiter)
    limiter.connect(ctx.destination)

    const events: Array<{ t0: number; gate: number; note: number; velocity: number }> = []
    if (mode === 'oneshot' || !hasSteps) {
      const root = params.steps.find((s) => s.active)?.note ?? 60
      events.push({ t0: 0.01, gate: bodySec - 0.01, note: root, velocity: 0.9 })
    } else {
      params.steps.forEach((step, idx) => {
        if (!step.active) return
        const swingOffset = idx % 2 === 1 ? stepDur * params.swing : 0
        const t0 = idx * stepDur + swingOffset
        let restSteps = 0
        for (let k = 1; k < 8; k++) {
          if (params.steps[(idx + k) % 16]?.active) break
          restSteps++
        }
        const naturalGate = step.accent ? stepDur * 1.3 : stepDur * 0.85
        const padGate = stepDur * Math.max(1, restSteps + 0.75)
        const gate = params.ampAttack > 0.25 ? Math.max(naturalGate, padGate) : naturalGate
        events.push({
          t0,
          gate: Math.max(gate, Math.min(1.6, params.ampAttack * 1.15)),
          note: step.note,
          velocity: step.accent ? Math.min(1, step.velocity * 1.15) : step.velocity,
        })
      })
    }

    const atkA = Math.max(0.004, params.ampAttack)
    const decA = Math.max(0.02, params.ampDecay)
    const relA = Math.max(0.03, params.ampRelease)
    const atkF = Math.max(0.004, params.fltAttack)
    const decF = Math.max(0.02, params.fltDecay)

    for (const ev of events) {
      const freq = midiToFreq(ev.note)
      const stopT = ev.t0 + ev.gate + relA + 0.06

      const filter = ctx.createBiquadFilter()
      filter.type = params.filterType
      filter.Q.setValueAtTime(Math.max(0.5, params.filterResonance), ev.t0)
      const baseCut = Math.max(60, Math.min(18000, params.filterCutoff))
      const peakCut = Math.max(80, Math.min(18500, baseCut + params.filterEnvAmount * ev.velocity))
      const susCut = Math.max(
        80,
        Math.min(18500, baseCut + params.filterEnvAmount * params.fltSustain * ev.velocity)
      )
      filter.frequency.setValueAtTime(baseCut, ev.t0)
      filter.frequency.linearRampToValueAtTime(peakCut, ev.t0 + atkF)
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, susCut), ev.t0 + atkF + decF)

      const env = ctx.createGain()
      const peak = Math.max(0.06, ev.velocity * 0.44)
      const sus = Math.max(0.001, peak * Math.max(0.015, params.ampSustain))
      scheduleOfflineEnvelope(env.gain, ev.t0, ev.gate, atkA, decA, peak, sus, relA)

      // Osc 1 (panned slightly left when chorus is active for true stereo width)
      const osc1 = ctx.createOscillator()
      osc1.type = params.osc1Wave
      osc1.frequency.setValueAtTime(freq, ev.t0)
      osc1.detune.setValueAtTime(params.osc1Detune - params.chorusDepth * 11, ev.t0)
      const g1 = ctx.createGain()
      g1.gain.value = params.osc1Level
      const pan1 = ctx.createStereoPanner()
      pan1.pan.value = -params.chorusDepth * 0.45
      osc1.connect(g1)
      g1.connect(pan1)
      pan1.connect(filter)
      osc1.start(ev.t0)
      osc1.stop(stopT)

      if (params.chorusDepth > 0.06) {
        const twin = ctx.createOscillator()
        twin.type = params.osc1Wave
        twin.frequency.setValueAtTime(freq, ev.t0)
        twin.detune.setValueAtTime(params.osc1Detune + params.chorusDepth * 13, ev.t0)
        const gt = ctx.createGain()
        gt.gain.value = params.osc1Level * params.chorusDepth * 0.55
        const panT = ctx.createStereoPanner()
        panT.pan.value = params.chorusDepth * 0.45
        twin.connect(gt)
        gt.connect(panT)
        panT.connect(filter)
        twin.start(ev.t0)
        twin.stop(stopT)
      }

      if (params.osc2Level > 0.01) {
        const osc2 = ctx.createOscillator()
        osc2.type = params.osc2Wave
        osc2.frequency.setValueAtTime(freq * Math.pow(2, params.osc2Semi / 12), ev.t0)
        osc2.detune.setValueAtTime(params.osc2Detune, ev.t0)
        const g2 = ctx.createGain()
        g2.gain.value = params.osc2Level * 0.85
        osc2.connect(g2)
        g2.connect(filter)
        osc2.start(ev.t0)
        osc2.stop(stopT)
      }

      if (params.subLevel > 0.01) {
        const sub = ctx.createOscillator()
        sub.type = 'sine'
        sub.frequency.setValueAtTime(freq * 0.5, ev.t0)
        const gs = ctx.createGain()
        gs.gain.value = params.subLevel * 0.65
        sub.connect(gs)
        gs.connect(filter)
        sub.start(ev.t0)
        sub.stop(stopT)
      }

      let fmGain: GainNode | null = null
      if (params.fmIndex > 1) {
        const fm = ctx.createOscillator()
        fm.type = 'sine'
        fm.frequency.setValueAtTime(freq * params.fmRatio, ev.t0)
        fmGain = ctx.createGain()
        fmGain.gain.setValueAtTime(params.fmIndex * ev.velocity, ev.t0)
        fm.connect(fmGain)
        fmGain.connect(osc1.frequency)
        fm.start(ev.t0)
        fm.stop(stopT)
      }

      if (params.noiseLevel > 0.01) {
        const nSrc = ctx.createBufferSource()
        nSrc.buffer = noiseBuffer
        nSrc.loop = true
        const ng = ctx.createGain()
        ng.gain.value = params.noiseLevel * 0.45
        nSrc.connect(ng)
        ng.connect(filter)
        nSrc.start(ev.t0)
        nSrc.stop(stopT)
      }

      if (params.lfoDepth > 0.01) {
        const lfo = ctx.createOscillator()
        lfo.type = 'sine'
        lfo.frequency.setValueAtTime(params.lfoRate, ev.t0)
        const lg = ctx.createGain()
        if (params.lfoTarget === 'cutoff') {
          lg.gain.value = baseCut * params.lfoDepth * 0.65
          lfo.connect(lg)
          lg.connect(filter.frequency)
        } else if (params.lfoTarget === 'pitch') {
          lg.gain.value = params.lfoDepth * 70
          lfo.connect(lg)
          lg.connect(osc1.detune)
        } else if (params.lfoTarget === 'fm' && fmGain) {
          lg.gain.value = params.fmIndex * params.lfoDepth * 0.65
          lfo.connect(lg)
          lg.connect(fmGain.gain)
        }
        lfo.start(ev.t0)
        lfo.stop(stopT)
      }

      filter.connect(env)
      env.connect(voiceSum)
    }

    const rendered = await ctx.startRendering()
    return encodeWavPcm16(rendered.getChannelData(0), rendered.getChannelData(1), sampleRate)
  }

  const probe = renderAcousticProbe(params)
  return encodeWavPcm16(probe.left, probe.right, probe.sampleRate)
}

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value))
  const bytes = [v & 0x7f]
  v >>= 7
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80)
    v >>= 7
  }
  return bytes
}

/**
 * Export the patch's 16-step sequence as a valid Standard MIDI File (SMF Type 0, .mid).
 */
export function encodePatchMidi(params: SynthPatchParams, trackName = 'SynthGrove Patch'): Uint8Array {
  const ticksPerQuarter = 480
  const ticksPerStep = ticksPerQuarter / 4
  const microsPerQuarter = Math.round(60_000_000 / Math.max(50, params.bpm))

  const events: Array<{ tick: number; bytes: number[] }> = []

  events.push({
    tick: 0,
    bytes: [
      0xff,
      0x51,
      0x03,
      (microsPerQuarter >> 16) & 0xff,
      (microsPerQuarter >> 8) & 0xff,
      microsPerQuarter & 0xff,
    ],
  })

  const nameBytes = Array.from(new TextEncoder().encode(trackName.slice(0, 64)))
  events.push({
    tick: 0,
    bytes: [0xff, 0x03, nameBytes.length, ...nameBytes],
  })

  params.steps.forEach((step, idx) => {
    if (!step.active) return
    const swingTicks = idx % 2 === 1 ? Math.round(ticksPerStep * params.swing) : 0
    const startTick = idx * ticksPerStep + swingTicks
    const durTicks = Math.round(ticksPerStep * (step.accent ? 1.2 : 0.82))
    const note = Math.max(0, Math.min(127, Math.round(step.note)))
    const vel = Math.max(1, Math.min(127, Math.round(step.velocity * 127)))

    events.push({ tick: startTick, bytes: [0x90, note, vel] })
    events.push({ tick: startTick + durTicks, bytes: [0x80, note, 0] })
  })

  events.sort((a, b) => a.tick - b.tick)

  const trackData: number[] = []
  let lastTick = 0
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick)
    lastTick = ev.tick
    trackData.push(...writeVarLen(delta), ...ev.bytes)
  }
  trackData.push(0x00, 0xff, 0x2f, 0x00)

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    (ticksPerQuarter >> 8) & 0xff,
    ticksPerQuarter & 0xff,
  ]

  const trackLen = trackData.length
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b,
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ]

  return new Uint8Array([...header, ...trackHeader, ...trackData])
}

export function triggerFileDownload(data: Uint8Array, filename: string, mime: string): void {
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const blob = new Blob([copy], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
