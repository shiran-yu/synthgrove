import type { SynthPatchParams } from '../types/synth'

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

export function midiToNoteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const octave = Math.floor(midi / 12) - 1
  return `${names[((midi % 12) + 12) % 12]}${octave}`
}

interface ActiveVoice {
  note: number
  stopAt: (when: number) => void
  updateFilter?: (cutoff: number, q: number, filterType: BiquadFilterType, when: number) => void
}

/**
 * Compute analytical ADSR level at a future scheduled gate-off time so scheduled
 * note-offs NEVER wipe out active attack ramps on long-attack pads.
 */
function analyticalEnvelopeAt(
  elapsedSec: number,
  attack: number,
  decay: number,
  peakGain: number,
  sustainGain: number
): number {
  const t = Math.max(0, elapsedSec)
  if (t <= attack) {
    return Math.max(0.0005, 0.0001 + (peakGain - 0.0001) * (t / Math.max(0.004, attack)))
  }
  const td = t - attack
  if (td < decay) {
    const ratio = td / Math.max(0.02, decay)
    return Math.max(0.0005, peakGain * Math.pow(sustainGain / Math.max(0.0005, peakGain), ratio))
  }
  return Math.max(0.0005, sustainGain)
}

/**
 * Deterministic stereo impulse response for algorithmic ConvolverNode reverb.
 */
export function createImpulseResponse(
  ctx: BaseAudioContext,
  decaySeconds: number
): AudioBuffer {
  const duration = Math.max(0.4, Math.min(5.5, decaySeconds))
  const length = Math.floor(ctx.sampleRate * duration)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  let seed = 0x517cc1b7
  const nextRand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return (seed / 0xffffffff) * 2 - 1
  }
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    let lp = 0
    // Distinct stereo decorrelation seeds per channel
    if (ch === 1) seed ^= 0x9e3779b9
    for (let i = 0; i < length; i++) {
      const t = i / length
      const env = Math.pow(1 - t, 2.35)
      const raw = nextRand() * env
      lp = lp * 0.58 + raw * 0.42
      data[i] = lp * (ch === 0 ? 1 : 0.96)
    }
  }
  return buffer
}

export function createDriveCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 1024
  const curve = new Float32Array(new ArrayBuffer(samples * 4))
  const k = 1 + Math.max(0, drive) * 18
  const norm = Math.tanh(k)
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1
    curve[i] = Math.tanh(x * k) / norm
  }
  return curve
}

export function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = ctx.sampleRate * 2
  const buf = ctx.createBuffer(1, length, ctx.sampleRate)
  const ch = buf.getChannelData(0)
  let seed = 0x2468ace1
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    ch[i] = (seed / 0xffffffff) * 2 - 1
  }
  return buf
}

/**
 * Polyphonic Web Audio synthesizer engine with stereo FX bus, live oscilloscope/FFT
 * AnalyserNode, isolated audition voice bus, and precision look-ahead 16-step sequencer.
 */
export class SynthEngine {
  private ctx: AudioContext | null = null
  private params: SynthPatchParams
  private voices = new Map<number, ActiveVoice>()
  private scheduledVoices = new Set<ActiveVoice>()
  private noiseBuffer: AudioBuffer | null = null

  // Persistent FX bus nodes
  private voiceSum: GainNode | null = null
  private driveNode: WaveShaperNode | null = null
  private dryGain: GainNode | null = null
  private delayL: DelayNode | null = null
  private delayR: DelayNode | null = null
  private delayFbL: GainNode | null = null
  private delayFbR: GainNode | null = null
  private delayWet: GainNode | null = null
  private delayMerger: ChannelMergerNode | null = null
  private reverbNode: ConvolverNode | null = null
  private reverbWet: GainNode | null = null
  private masterGain: GainNode | null = null
  private limiter: DynamicsCompressorNode | null = null
  private analyser: AnalyserNode | null = null
  private lastReverbDecay = -1
  private lastDrive = -1

  // Sequencer state
  private seqTimer: number | null = null
  private seqStep = 0
  private seqNextTime = 0
  private isPlaying = false
  private onStepCallback: ((step: number) => void) | null = null

  constructor(initialParams: SynthPatchParams) {
    this.params = initialParams
  }

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null

    if (!this.ctx) {
      this.ctx = new AudioCtx()
      this.buildFxBus(this.ctx)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  private buildFxBus(ctx: AudioContext): void {
    this.noiseBuffer = createNoiseBuffer(ctx)

    this.voiceSum = ctx.createGain()
    this.voiceSum.gain.value = 0.55

    this.driveNode = ctx.createWaveShaper()
    this.driveNode.oversample = '2x'

    this.dryGain = ctx.createGain()

    this.delayL = ctx.createDelay(1.5)
    this.delayR = ctx.createDelay(1.5)
    this.delayFbL = ctx.createGain()
    this.delayFbR = ctx.createGain()
    this.delayWet = ctx.createGain()
    this.delayMerger = ctx.createChannelMerger(2)

    this.reverbNode = ctx.createConvolver()
    this.reverbWet = ctx.createGain()

    this.masterGain = ctx.createGain()
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.threshold.value = -3
    this.limiter.knee.value = 6
    this.limiter.ratio.value = 12
    this.limiter.attack.value = 0.003
    this.limiter.release.value = 0.12

    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 1024
    this.analyser.smoothingTimeConstant = 0.78

    this.voiceSum.connect(this.driveNode)

    this.driveNode.connect(this.dryGain)
    this.dryGain.connect(this.masterGain)

    this.driveNode.connect(this.delayL)
    this.delayL.connect(this.delayFbL)
    this.delayFbL.connect(this.delayR)
    this.delayR.connect(this.delayFbR)
    this.delayFbR.connect(this.delayL)
    this.delayL.connect(this.delayMerger, 0, 0)
    this.delayR.connect(this.delayMerger, 0, 1)
    this.delayMerger.connect(this.delayWet)
    this.delayWet.connect(this.masterGain)

    this.driveNode.connect(this.reverbNode)
    this.reverbNode.connect(this.reverbWet)
    this.reverbWet.connect(this.masterGain)

    this.masterGain.connect(this.limiter)
    this.limiter.connect(this.analyser)
    this.analyser.connect(ctx.destination)

    this.applyFxParams()
  }

  public updateParams(next: SynthPatchParams): void {
    this.params = next
    if (this.ctx) {
      this.applyFxParams()
      const now = this.ctx.currentTime
      const cutoff = Math.max(60, Math.min(18000, next.filterCutoff))
      const q = Math.max(0.5, next.filterResonance)
      for (const v of this.voices.values()) {
        v.updateFilter?.(cutoff, q, next.filterType, now)
      }
      for (const v of this.scheduledVoices) {
        v.updateFilter?.(cutoff, q, next.filterType, now)
      }
    }
  }

  private applyFxParams(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    const p = this.params

    if (this.driveNode && Math.abs(this.lastDrive - p.drive) > 0.01) {
      this.driveNode.curve = createDriveCurve(p.drive)
      this.lastDrive = p.drive
    }
    if (this.delayL && this.delayR && this.delayFbL && this.delayFbR && this.delayWet) {
      this.delayL.delayTime.setTargetAtTime(Math.max(0.03, p.delayTime), now, 0.03)
      this.delayR.delayTime.setTargetAtTime(Math.max(0.04, p.delayTime * 1.18), now, 0.03)
      const fb = Math.min(0.75, Math.max(0, p.delayFeedback))
      this.delayFbL.gain.setTargetAtTime(fb, now, 0.03)
      this.delayFbR.gain.setTargetAtTime(fb * 0.92, now, 0.03)
      this.delayWet.gain.setTargetAtTime(p.delayMix * 0.8, now, 0.03)
    }
    if (this.reverbNode && this.reverbWet) {
      if (Math.abs(this.lastReverbDecay - p.reverbDecay) > 0.15) {
        this.reverbNode.buffer = createImpulseResponse(this.ctx, p.reverbDecay)
        this.lastReverbDecay = p.reverbDecay
      }
      this.reverbWet.gain.setTargetAtTime(p.reverbMix * 0.85, now, 0.04)
    }
    if (this.dryGain) {
      this.dryGain.gain.setTargetAtTime(1 - p.reverbMix * 0.25, now, 0.03)
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(p.masterGain * 0.85, now, 0.02)
    }
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser
  }

  private spawnVoice(
    ctx: AudioContext,
    dest: AudioNode,
    p: SynthPatchParams,
    midi: number,
    velocity: number,
    startTime: number,
    fixedGateSec?: number
  ): ActiveVoice {
    const baseFreq = midiToFreq(midi)
    const voiceOut = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = p.filterType
    filter.Q.setValueAtTime(Math.max(0.5, p.filterResonance), startTime)

    const atkF = Math.max(0.004, p.fltAttack)
    const decF = Math.max(0.02, p.fltDecay)
    const baseCut = Math.max(60, Math.min(18000, p.filterCutoff))
    const peakCut = Math.max(80, Math.min(18500, baseCut + p.filterEnvAmount * velocity))
    const susCut = Math.max(
      80,
      Math.min(18500, baseCut + p.filterEnvAmount * p.fltSustain * velocity)
    )
    filter.frequency.setValueAtTime(baseCut, startTime)
    filter.frequency.linearRampToValueAtTime(peakCut, startTime + atkF)
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, susCut), startTime + atkF + decF)

    // Amp ADSR — exact future-safe scheduling so long-attack pads never cancel their own attack
    const atkA = Math.max(0.004, p.ampAttack)
    const decA = Math.max(0.02, p.ampDecay)
    const relA = Math.max(0.03, p.ampRelease)
    const peakGain = Math.max(0.06, velocity * 0.44)
    const susGain = Math.max(0.001, peakGain * Math.max(0.015, p.ampSustain))

    voiceOut.gain.setValueAtTime(0.0001, startTime)

    if (fixedGateSec !== undefined) {
      const gateEnd = startTime + Math.max(0.04, fixedGateSec)
      const atkEnd = startTime + atkA
      const decEnd = atkEnd + decA

      if (gateEnd <= atkEnd) {
        // Gate closes during attack: ramp linearly to exact proportional level, then release
        const levelAtGate = analyticalEnvelopeAt(gateEnd - startTime, atkA, decA, peakGain, susGain)
        voiceOut.gain.linearRampToValueAtTime(levelAtGate, gateEnd)
        voiceOut.gain.exponentialRampToValueAtTime(0.0001, gateEnd + relA)
      } else if (gateEnd <= decEnd) {
        // Gate closes during decay
        const levelAtGate = analyticalEnvelopeAt(gateEnd - startTime, atkA, decA, peakGain, susGain)
        voiceOut.gain.linearRampToValueAtTime(peakGain, atkEnd)
        voiceOut.gain.exponentialRampToValueAtTime(levelAtGate, gateEnd)
        voiceOut.gain.exponentialRampToValueAtTime(0.0001, gateEnd + relA)
      } else {
        // Full attack -> decay -> sustain hold -> release
        voiceOut.gain.linearRampToValueAtTime(peakGain, atkEnd)
        voiceOut.gain.exponentialRampToValueAtTime(susGain, decEnd)
        voiceOut.gain.setValueAtTime(susGain, gateEnd)
        voiceOut.gain.exponentialRampToValueAtTime(0.0001, gateEnd + relA)
      }
    } else {
      voiceOut.gain.linearRampToValueAtTime(peakGain, startTime + atkA)
      voiceOut.gain.exponentialRampToValueAtTime(susGain, startTime + atkA + decA)
    }

    // Stereo voice pan spread via osc1 (panned left) + chorus twin (panned right)
    const osc1 = ctx.createOscillator()
    osc1.type = p.osc1Wave
    osc1.frequency.setValueAtTime(baseFreq, startTime)
    osc1.detune.setValueAtTime(p.osc1Detune - p.chorusDepth * 11, startTime)
    const osc1Gain = ctx.createGain()
    osc1Gain.gain.value = p.osc1Level
    osc1.connect(osc1Gain)
    if (p.chorusDepth > 0.06 && typeof ctx.createStereoPanner === 'function') {
      const panL = ctx.createStereoPanner()
      panL.pan.setValueAtTime(-Math.min(0.65, p.chorusDepth * 0.65), startTime)
      osc1Gain.connect(panL)
      panL.connect(filter)
    } else {
      osc1Gain.connect(filter)
    }

    const nodesToStop: AudioScheduledSourceNode[] = [osc1]

    if (p.chorusDepth > 0.06) {
      const osc1Twin = ctx.createOscillator()
      osc1Twin.type = p.osc1Wave
      osc1Twin.frequency.setValueAtTime(baseFreq, startTime)
      osc1Twin.detune.setValueAtTime(p.osc1Detune + p.chorusDepth * 13, startTime)
      const twinGain = ctx.createGain()
      twinGain.gain.value = p.osc1Level * p.chorusDepth * 0.55
      osc1Twin.connect(twinGain)
      if (typeof ctx.createStereoPanner === 'function') {
        const panR = ctx.createStereoPanner()
        panR.pan.setValueAtTime(Math.min(0.65, p.chorusDepth * 0.65), startTime)
        twinGain.connect(panR)
        panR.connect(filter)
      } else {
        twinGain.connect(filter)
      }
      nodesToStop.push(osc1Twin)
    }

    if (p.osc2Level > 0.01) {
      const osc2 = ctx.createOscillator()
      osc2.type = p.osc2Wave
      osc2.frequency.setValueAtTime(baseFreq * Math.pow(2, p.osc2Semi / 12), startTime)
      osc2.detune.setValueAtTime(p.osc2Detune, startTime)
      const osc2Gain = ctx.createGain()
      osc2Gain.gain.value = p.osc2Level * 0.85
      osc2.connect(osc2Gain)
      osc2Gain.connect(filter)
      nodesToStop.push(osc2)
    }

    if (p.subLevel > 0.01) {
      const sub = ctx.createOscillator()
      sub.type = 'sine'
      sub.frequency.setValueAtTime(baseFreq * 0.5, startTime)
      const subGain = ctx.createGain()
      subGain.gain.value = p.subLevel * 0.65
      sub.connect(subGain)
      subGain.connect(filter)
      nodesToStop.push(sub)
    }

    let fmGain: GainNode | null = null
    if (p.fmIndex > 1) {
      const fmOsc = ctx.createOscillator()
      fmOsc.type = 'sine'
      fmOsc.frequency.setValueAtTime(baseFreq * p.fmRatio, startTime)
      fmGain = ctx.createGain()
      fmGain.gain.setValueAtTime(p.fmIndex * velocity, startTime)
      fmOsc.connect(fmGain)
      fmGain.connect(osc1.frequency)
      nodesToStop.push(fmOsc)
    }

    if (p.noiseLevel > 0.01 && this.noiseBuffer) {
      const noiseSrc = ctx.createBufferSource()
      noiseSrc.buffer = this.noiseBuffer
      noiseSrc.loop = true
      const noiseGain = ctx.createGain()
      noiseGain.gain.value = p.noiseLevel * 0.45
      noiseSrc.connect(noiseGain)
      noiseGain.connect(filter)
      nodesToStop.push(noiseSrc)
    }

    if (p.lfoDepth > 0.01) {
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(p.lfoRate, startTime)
      const lfoGain = ctx.createGain()
      if (p.lfoTarget === 'cutoff') {
        lfoGain.gain.value = baseCut * p.lfoDepth * 0.65
        lfo.connect(lfoGain)
        lfoGain.connect(filter.frequency)
      } else if (p.lfoTarget === 'pitch') {
        lfoGain.gain.value = p.lfoDepth * 70
        lfo.connect(lfoGain)
        lfoGain.connect(osc1.detune)
      } else if (p.lfoTarget === 'fm' && fmGain) {
        lfoGain.gain.value = p.fmIndex * p.lfoDepth * 0.65
        lfo.connect(lfoGain)
        lfoGain.connect(fmGain.gain)
      }
      nodesToStop.push(lfo)
    }

    filter.connect(voiceOut)
    voiceOut.connect(dest)

    for (const node of nodesToStop) {
      node.start(startTime)
      if (fixedGateSec !== undefined) {
        node.stop(startTime + Math.max(0.04, fixedGateSec) + relA + 0.06)
      }
    }

    let stopped = false
    const stopAt = (when: number) => {
      if (stopped) return
      stopped = true
      const stopTime = Math.max(startTime + 0.005, when)
      const level = analyticalEnvelopeAt(stopTime - startTime, atkA, decA, peakGain, susGain)
      const fadeOut = fixedGateSec !== undefined ? Math.min(0.06, relA) : relA
      try {
        voiceOut.gain.cancelScheduledValues(stopTime)
        voiceOut.gain.setValueAtTime(level, stopTime)
        voiceOut.gain.exponentialRampToValueAtTime(0.0001, stopTime + fadeOut)
        for (const node of nodesToStop) {
          node.stop(stopTime + fadeOut + 0.04)
        }
      } catch {
        // Ignore already-stopped nodes
      }
    }

    const updateFilter = (
      cutoff: number,
      q: number,
      filterType: BiquadFilterType,
      when: number
    ) => {
      if (stopped) return
      try {
        if (filter.type !== filterType) filter.type = filterType
        filter.frequency.cancelScheduledValues(when)
        filter.frequency.setTargetAtTime(cutoff, when, 0.025)
        filter.Q.cancelScheduledValues(when)
        filter.Q.setTargetAtTime(q, when, 0.025)
      } catch {
        // Ignore disposed filter
      }
    }

    return { note: midi, stopAt, updateFilter }
  }

  public noteOn(midi: number, velocity = 0.85, startTime?: number): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.voiceSum) return
    const now = startTime ?? ctx.currentTime

    if (this.voices.has(midi)) {
      this.voices.get(midi)?.stopAt(now)
      this.voices.delete(midi)
    }

    const voice = this.spawnVoice(ctx, this.voiceSum, this.params, midi, velocity, now)
    this.voices.set(midi, voice)
  }

  public noteOff(midi: number, when?: number): void {
    const voice = this.voices.get(midi)
    if (!voice || !this.ctx) return
    voice.stopAt(when ?? this.ctx.currentTime)
    this.voices.delete(midi)
  }

  public triggerNote(midi: number, durationSec = 0.35, velocity = 0.85, startTime?: number): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.voiceSum) return
    const t0 = startTime ?? ctx.currentTime
    // Give long-attack pads enough gate to bloom audibly during sequencer & chord playback
    const effectiveGate = Math.max(durationSec, Math.min(1.6, this.params.ampAttack * 1.15))
    const voice = this.spawnVoice(ctx, this.voiceSum, this.params, midi, velocity, t0, effectiveGate)
    this.scheduledVoices.add(voice)
    const cleanupMs = Math.ceil((Math.max(0, t0 - ctx.currentTime) + effectiveGate + this.params.ampRelease + 0.2) * 1000)
    window.setTimeout(() => {
      this.scheduledVoices.delete(voice)
    }, cleanupMs)
  }

  public auditionChord(): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const root = this.params.steps.find((s) => s.active)?.note ?? 60
    const gate = Math.max(0.7, Math.min(1.8, this.params.ampAttack + 0.45))
    this.triggerNote(root, gate, 0.88, now)
    this.triggerNote(root + 7, gate * 0.92, 0.68, now + 0.06)
    this.triggerNote(root + 12, gate * 0.85, 0.56, now + 0.12)
  }

  /**
   * Isolated one-shot audition for neighbor/tree/atlas cards: plays a clean preview
   * chord through an isolated FX-matched bus (drive + delay + reverb) WITHOUT mutating
   * this.params or clobbering an active playing sequencer's FX bus, then disconnects cleanly.
   */
  public auditionSnapshot(snapshot: SynthPatchParams): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.limiter) return
    const now = ctx.currentTime
    const previewGain = ctx.createGain()
    previewGain.gain.value = snapshot.masterGain * 0.5
    const previewDrive = ctx.createWaveShaper()
    previewDrive.curve = createDriveCurve(snapshot.drive)

    const dry = ctx.createGain()
    dry.gain.value = 1 - snapshot.reverbMix * 0.25
    previewDrive.connect(dry)
    dry.connect(previewGain)

    const nodesToDisconnect: AudioNode[] = [previewDrive, dry, previewGain]

    if (snapshot.delayMix > 0.03) {
      const dL = ctx.createDelay(1.5)
      const dR = ctx.createDelay(1.5)
      const fbL = ctx.createGain()
      const fbR = ctx.createGain()
      const dWet = ctx.createGain()
      const merger = ctx.createChannelMerger(2)
      dL.delayTime.value = Math.max(0.03, snapshot.delayTime)
      dR.delayTime.value = Math.max(0.04, snapshot.delayTime * 1.18)
      const fb = Math.min(0.68, Math.max(0, snapshot.delayFeedback))
      fbL.gain.value = fb
      fbR.gain.value = fb * 0.92
      dWet.gain.value = snapshot.delayMix * 0.72
      previewDrive.connect(dL)
      dL.connect(fbL)
      fbL.connect(dR)
      dR.connect(fbR)
      fbR.connect(dL)
      dL.connect(merger, 0, 0)
      dR.connect(merger, 0, 1)
      merger.connect(dWet)
      dWet.connect(previewGain)
      nodesToDisconnect.push(dL, dR, fbL, fbR, dWet, merger)
    }

    if (snapshot.reverbMix > 0.03) {
      const rev = ctx.createConvolver()
      rev.buffer = createImpulseResponse(ctx, Math.min(2.6, snapshot.reverbDecay))
      const revWet = ctx.createGain()
      revWet.gain.value = snapshot.reverbMix * 0.8
      previewDrive.connect(rev)
      rev.connect(revWet)
      revWet.connect(previewGain)
      nodesToDisconnect.push(rev, revWet)
    }

    previewGain.connect(this.limiter)

    const root = snapshot.steps.find((s) => s.active)?.note ?? 60
    const gate = Math.max(0.55, Math.min(1.5, snapshot.ampAttack + 0.35))
    this.spawnVoice(ctx, previewDrive, snapshot, root, 0.85, now, gate)
    this.spawnVoice(ctx, previewDrive, snapshot, root + 7, 0.66, now + 0.05, gate * 0.9)
    this.spawnVoice(ctx, previewDrive, snapshot, root + 12, 0.55, now + 0.1, gate * 0.85)

    const tailSec = gate + Math.min(2.8, snapshot.ampRelease) + Math.min(2.8, snapshot.reverbDecay) + 0.6
    window.setTimeout(() => {
      for (const n of nodesToDisconnect) {
        try {
          n.disconnect()
        } catch {
          // Ignore already-disconnected nodes
        }
      }
    }, Math.ceil(tailSec * 1000))
  }

  public startSequencer(onStep: (step: number) => void): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    this.stopSequencer()
    this.isPlaying = true
    this.seqStep = 0
    this.seqNextTime = ctx.currentTime + 0.04
    this.onStepCallback = onStep

    const lookaheadMs = 25
    const scheduleAheadSec = 0.11

    const tick = () => {
      if (!this.isPlaying || !this.ctx) return
      while (this.seqNextTime < this.ctx.currentTime + scheduleAheadSec) {
        const stepIdx = this.seqStep
        const step = this.params.steps[stepIdx]
        const stepDur = 60 / Math.max(50, this.params.bpm) / 4
        const swingOffset = stepIdx % 2 === 1 ? stepDur * this.params.swing : 0
        const noteStart = this.seqNextTime + swingOffset

        if (step && step.active) {
          const vel = step.accent ? Math.min(1, step.velocity * 1.15) : step.velocity
          // Count silent steps following this note so long-attack pads sustain cleanly across rests
          let restSteps = 0
          for (let k = 1; k < 8; k++) {
            const nxt = this.params.steps[(stepIdx + k) % 16]
            if (nxt?.active) break
            restSteps++
          }
          const naturalGate = stepDur * (step.accent ? 1.3 : 0.85)
          const padGate = stepDur * Math.max(1, restSteps + 0.75)
          const gate = this.params.ampAttack > 0.25 ? Math.max(naturalGate, padGate) : naturalGate
          this.triggerNote(step.note, gate, vel, noteStart)
        }

        const delayUi = Math.max(0, (noteStart - this.ctx.currentTime) * 1000)
        window.setTimeout(() => {
          if (this.isPlaying) this.onStepCallback?.(stepIdx)
        }, delayUi)

        this.seqNextTime += stepDur
        this.seqStep = (this.seqStep + 1) % 16
      }
    }

    tick()
    this.seqTimer = window.setInterval(tick, lookaheadMs)
  }

  public stopSequencer(): void {
    this.isPlaying = false
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer)
      this.seqTimer = null
    }
    this.panic()
  }

  public panic(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const v of this.voices.values()) {
      v.stopAt(now)
    }
    this.voices.clear()
    for (const v of this.scheduledVoices) {
      v.stopAt(now)
    }
    this.scheduledVoices.clear()
  }

  public dispose(): void {
    this.stopSequencer()
    if (this.ctx) {
      void this.ctx.close()
      this.ctx = null
    }
  }
}
