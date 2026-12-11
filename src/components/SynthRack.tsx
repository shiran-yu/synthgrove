import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Shuffle, Trash2, Volume2 } from 'lucide-react'
import type { FilterType, LfoTarget, SynthPatchParams, WaveformType } from '../types/synth'
import { midiToNoteName } from '../audio/synthEngine'

interface SynthRackProps {
  params: SynthPatchParams
  baseParams: SynthPatchParams
  onChange: (next: SynthPatchParams) => void
  onNoteOn: (midi: number) => void
  onNoteOff: (midi: number) => void
  activeStep: number
  isPlaying: boolean
  keyboardDisabled?: boolean
}

interface SliderControlProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  display: string
  accent?: 'amber' | 'cyan'
  isModified?: boolean
  onReset?: () => void
  onChange: (val: number) => void
}

function SliderControl({
  label,
  value,
  min,
  max,
  step = 0.01,
  display,
  accent = 'amber',
  isModified = false,
  onReset,
  onChange,
}: SliderControlProps) {
  const span = Math.max(1e-6, max - min)
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100))
  const isBipolar = min < 0 && max > 0
  const zeroPct = isBipolar ? ((0 - min) / span) * 100 : 0
  const fillStart = isBipolar ? Math.min(zeroPct, pct) : 0
  const fillEnd = isBipolar ? Math.max(zeroPct, pct) : pct
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px] gap-1">
        <span className="text-[#c5b9aa] font-medium inline-flex items-center gap-1 truncate">
          {isModified && (
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                accent === 'cyan' ? 'bg-[#67c8e5]' : 'bg-[#f0a84b]'
              }`}
              title="Modified from loaded patch — double-click slider to reset"
            />
          )}
          <span className="truncate">{label}</span>
        </span>
        <span className="font-mono-tech text-[10px] text-[#f3ece0] tabular-nums shrink-0">
          {display}
        </span>
      </div>
      <div className="relative flex items-center">
        {isBipolar && (
          <span
            aria-hidden="true"
            style={{ left: `${zeroPct.toFixed(1)}%` }}
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[2px] h-2.5 rounded-full bg-white/30"
          />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={onReset}
          title={onReset && isModified ? 'Double-click to reset to loaded patch value' : undefined}
          style={
            {
              '--fill-pct': `${pct.toFixed(1)}%`,
              '--fill-start': `${fillStart.toFixed(1)}%`,
              '--fill-end': `${fillEnd.toFixed(1)}%`,
            } as CSSProperties
          }
          className={`synth-slider w-full ${accent === 'cyan' ? 'cyan-thumb' : ''}`}
        />
      </div>
    </label>
  )
}

function AdsrCurveVisualizer({
  attack,
  decay,
  sustain,
  release,
}: {
  attack: number
  decay: number
  sustain: number
  release: number
}) {
  const w = 240
  const h = 44
  const padX = 6
  const padY = 5
  const innerW = w - padX * 2
  const innerH = h - padY * 2

  const aW = Math.max(8, (Math.min(attack, 2.0) / 2.0) * innerW * 0.28)
  const dW = Math.max(10, (Math.min(decay, 2.5) / 2.5) * innerW * 0.28)
  const rW = Math.max(12, (Math.min(release, 3.8) / 3.8) * innerW * 0.3)
  const sW = Math.max(16, innerW - aW - dW - rW)

  const x0 = padX
  const y0 = padY + innerH
  const x1 = x0 + aW
  const y1 = padY
  const x2 = x1 + dW
  const y2 = padY + innerH * (1 - Math.max(0, Math.min(1, sustain)))
  const x3 = x2 + sW
  const y3 = y2
  const x4 = Math.min(w - padX, x3 + rW)
  const y4 = y0

  const linePath = `M ${x0} ${y0} L ${x1} ${y1} Q ${x1 + dW * 0.35} ${y2} ${x2} ${y2} L ${x3} ${y3} Q ${x3 + rW * 0.35} ${y4} ${x4} ${y4}`
  const fillPath = `${linePath} L ${x0} ${y0} Z`

  return (
    <div className="rounded-lg bg-[#0d0a08] border border-white/8 px-2 py-1.5">
      <div className="flex items-center justify-between font-mono-tech text-[9px] text-[#9a8d7e] mb-0.5">
        <span>ADSR ENVELOPE</span>
        <span>A · D · S · R</span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-[42px] block"
        role="img"
        aria-label={`ADSR envelope curve: attack ${attack.toFixed(2)}s, decay ${decay.toFixed(2)}s, sustain ${Math.round(sustain * 100)}%, release ${release.toFixed(2)}s`}
      >
        <defs>
          <linearGradient id="adsrFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f0a84b" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#f0a84b" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={padX} y1={y0} x2={w - padX} y2={y0} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <line
          x1={x2}
          y1={padY}
          x2={x2}
          y2={y0}
          stroke="rgba(255,255,255,0.08)"
          strokeDasharray="2 2"
          strokeWidth="1"
        />
        <line
          x1={x3}
          y1={padY}
          x2={x3}
          y2={y0}
          stroke="rgba(255,255,255,0.08)"
          strokeDasharray="2 2"
          strokeWidth="1"
        />
        <path d={fillPath} fill="url(#adsrFill)" />
        <path d={linePath} fill="none" stroke="#f0a84b" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx={x1} cy={y1} r="2.4" fill="#fff6e5" />
        <circle cx={x2} cy={y2} r="2.2" fill="#f0a84b" />
        <circle cx={x3} cy={y3} r="2.2" fill="#67c8e5" />
      </svg>
    </div>
  )
}

const WAVES: Array<{ value: WaveformType; label: string }> = [
  { value: 'sawtooth', label: 'SAW' },
  { value: 'square', label: 'SQR' },
  { value: 'triangle', label: 'TRI' },
  { value: 'sine', label: 'SIN' },
]

const FILTERS: Array<{ value: FilterType; label: string }> = [
  { value: 'lowpass', label: 'LPF' },
  { value: 'bandpass', label: 'BPF' },
  { value: 'highpass', label: 'HPF' },
]

const LFO_TARGETS: Array<{ value: LfoTarget; label: string }> = [
  { value: 'cutoff', label: 'Cutoff' },
  { value: 'pitch', label: 'Pitch' },
  { value: 'fm', label: 'FM' },
]

// 1.5-octave (18-key, C through F) playable keyboard with QWERTY mapping
const KEYBOARD_KEYS = [
  { offset: 0, black: false, keyLabel: 'A' },
  { offset: 1, black: true, keyLabel: 'W' },
  { offset: 2, black: false, keyLabel: 'S' },
  { offset: 3, black: true, keyLabel: 'E' },
  { offset: 4, black: false, keyLabel: 'D' },
  { offset: 5, black: false, keyLabel: 'F' },
  { offset: 6, black: true, keyLabel: 'T' },
  { offset: 7, black: false, keyLabel: 'G' },
  { offset: 8, black: true, keyLabel: 'Y' },
  { offset: 9, black: false, keyLabel: 'H' },
  { offset: 10, black: true, keyLabel: 'U' },
  { offset: 11, black: false, keyLabel: 'J' },
  { offset: 12, black: false, keyLabel: 'K' },
  { offset: 13, black: true, keyLabel: 'O' },
  { offset: 14, black: false, keyLabel: 'L' },
  { offset: 15, black: true, keyLabel: 'P' },
  { offset: 16, black: false, keyLabel: ';' },
  { offset: 17, black: false, keyLabel: "'" },
]

const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]

export function SynthRack({
  params,
  baseParams,
  onChange,
  onNoteOn,
  onNoteOff,
  activeStep,
  isPlaying,
  keyboardDisabled = false,
}: SynthRackProps) {
  const [octave, setOctave] = useState(4)
  const [heldNotes, setHeldNotes] = useState<Set<number>>(new Set())
  const [rackTab, setRackTab] = useState<'all' | 'osc' | 'flt' | 'fx'>('all')
  // Track exact MIDI note played per physical QWERTY key so octave switches never hang notes
  const activeKeyNotesRef = useRef<Map<string, number>>(new Map())

  const baseMidi = (octave + 1) * 12 // octave 4 => C4 = 60

  const setField = <K extends keyof SynthPatchParams>(key: K, value: SynthPatchParams[K]) => {
    onChange({ ...params, [key]: value })
  }

  const isChanged = <K extends keyof SynthPatchParams>(key: K, eps = 0.015): boolean => {
    const a = baseParams[key]
    const b = params[key]
    if (typeof a === 'number' && typeof b === 'number') {
      return Math.abs(a - b) > eps
    }
    return a !== b
  }

  const releaseAllHeldNotes = useCallback(() => {
    activeKeyNotesRef.current.forEach((midi) => onNoteOff(midi))
    activeKeyNotesRef.current.clear()
    setHeldNotes((prev) => {
      prev.forEach((midi) => onNoteOff(midi))
      return prev.size > 0 ? new Set() : prev
    })
  }, [onNoteOff])

  // QWERTY computer keyboard playback (disabled inside form controls or open modals; cleans up on blur)
  useEffect(() => {
    if (keyboardDisabled) {
      releaseAllHeldNotes()
      return
    }
    const mapKey = new Map(KEYBOARD_KEYS.map((k) => [k.keyLabel.toLowerCase(), k.offset]))
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return
      }
      const key = e.key.toLowerCase()
      const offset = mapKey.get(key)
      if (offset === undefined) return
      if (activeKeyNotesRef.current.has(key)) return
      const midi = baseMidi + offset
      activeKeyNotesRef.current.set(key, midi)
      onNoteOn(midi)
      setHeldNotes((prev) => new Set(prev).add(midi))
    }
    const up = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      const midi = activeKeyNotesRef.current.get(key)
      if (midi === undefined) return
      activeKeyNotesRef.current.delete(key)
      onNoteOff(midi)
      setHeldNotes((prev) => {
        const next = new Set(prev)
        next.delete(midi)
        return next
      })
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', releaseAllHeldNotes)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', releaseAllHeldNotes)
    }
  }, [baseMidi, keyboardDisabled, onNoteOn, onNoteOff, releaseAllHeldNotes])

  // Log mapping for smooth filter cutoff slider (80..14000 Hz)
  const cutoffToSlider = (hz: number) =>
    Math.log2(Math.max(80, Math.min(14000, hz)) / 80) / Math.log2(14000 / 80)
  const sliderToCutoff = (v: number) => Math.round(80 * Math.pow(14000 / 80, v))

  const toggleStep = (idx: number) => {
    const nextSteps = params.steps.map((s, i) => (i === idx ? { ...s, active: !s.active } : s))
    setField('steps', nextSteps)
  }

  const cycleStepNote = (idx: number, delta: number) => {
    const nextSteps = params.steps.map((s, i) =>
      i === idx ? { ...s, active: true, note: Math.max(36, Math.min(84, s.note + delta)) } : s
    )
    setField('steps', nextSteps)
  }

  const toggleAccent = (idx: number) => {
    const nextSteps = params.steps.map((s, i) =>
      i === idx ? { ...s, active: true, accent: !s.accent } : s
    )
    setField('steps', nextSteps)
  }

  const randomizeGroove = () => {
    const root = baseMidi - 12
    const nextSteps = Array.from({ length: 16 }, (_, idx) => {
      const active = idx % 4 === 0 ? true : Math.random() < 0.45
      const deg = MINOR_SCALE[Math.floor(Math.random() * MINOR_SCALE.length)]
      return {
        active,
        note: Math.max(36, Math.min(84, root + deg)),
        velocity: Number((0.68 + Math.random() * 0.3).toFixed(2)),
        accent: idx % 4 === 0 && Math.random() < 0.65,
      }
    })
    setField('steps', nextSteps)
  }

  const clearGroove = () => {
    setField(
      'steps',
      params.steps.map((s) => ({ ...s, active: false }))
    )
  }

  const whiteKeys = KEYBOARD_KEYS.filter((k) => !k.black)
  const bpmPct = ((params.bpm - 68) / (164 - 68)) * 100
  const swingPct = (params.swing / 0.4) * 100

  const formatFilterEnv = (hz: number) => {
    const sign = hz >= 0 ? '+' : ''
    if (Math.abs(hz) >= 1000) return `${sign}${(hz / 1000).toFixed(1)} kHz`
    return `${sign}${Math.round(hz)} Hz`
  }

  return (
    <div className="space-y-3">
      {/* Compact module filter on small screens */}
      <div className="flex sm:hidden items-center gap-1 rounded-lg bg-[#161310] p-1 border border-white/8 text-xs font-mono-tech">
        {(['all', 'osc', 'flt', 'fx'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={rackTab === t}
            onClick={() => setRackTab(t)}
            className={`flex-1 py-1.5 rounded uppercase ${
              rackTab === t ? 'bg-[#f0a84b]/25 text-[#f6c177] font-semibold' : 'text-[#a89c8d]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* 3 Boutique Hardware Synth Modules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* MODULE 1: OSCILLATORS & FM */}
        {(rackTab === 'all' || rackTab === 'osc') && (
          <section className="rounded-xl border border-[#f0a84b]/15 bg-[#161310] p-3.5 space-y-3">
            <header className="flex items-center justify-between border-b border-white/6 pb-2">
              <h3 className="font-mono-tech text-[11px] uppercase tracking-widest text-[#f0a84b]">
                01 · Oscillators &amp; FM
              </h3>
              <span className="font-mono-tech text-[10px] text-[#9a8d7e]">DUAL + SUB</span>
            </header>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#c5b9aa]">
                <span>Osc 1 Wave</span>
                <div className="flex gap-1" role="group" aria-label="Oscillator 1 waveform">
                  {WAVES.map((w) => (
                    <button
                      key={w.value}
                      type="button"
                      aria-pressed={params.osc1Wave === w.value}
                      onClick={() => setField('osc1Wave', w.value)}
                      className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] transition ${
                        params.osc1Wave === w.value
                          ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold'
                          : 'bg-white/5 text-[#b5a898] hover:text-[#f3ece0]'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
              <SliderControl
                label="Osc 1 Detune"
                value={params.osc1Detune}
                min={-40}
                max={40}
                step={1}
                isModified={isChanged('osc1Detune', 0.5)}
                onReset={() => setField('osc1Detune', baseParams.osc1Detune)}
                display={`${params.osc1Detune > 0 ? '+' : ''}${Math.round(params.osc1Detune)} ct`}
                onChange={(v) => setField('osc1Detune', v)}
              />
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/5">
              <div className="flex items-center justify-between text-[11px] text-[#c5b9aa]">
                <span>Osc 2 Wave</span>
                <div className="flex gap-1" role="group" aria-label="Oscillator 2 waveform">
                  {WAVES.map((w) => (
                    <button
                      key={w.value}
                      type="button"
                      aria-pressed={params.osc2Wave === w.value}
                      onClick={() => setField('osc2Wave', w.value)}
                      className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] transition ${
                        params.osc2Wave === w.value
                          ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold'
                          : 'bg-white/5 text-[#b5a898] hover:text-[#f3ece0]'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderControl
                  label="Osc 2 Semi"
                  value={params.osc2Semi}
                  min={-24}
                  max={24}
                  step={1}
                  isModified={isChanged('osc2Semi', 0.5)}
                  onReset={() => setField('osc2Semi', baseParams.osc2Semi)}
                  display={`${params.osc2Semi > 0 ? '+' : ''}${params.osc2Semi} st`}
                  onChange={(v) => setField('osc2Semi', v)}
                />
                <SliderControl
                  label="Osc 2 Mix"
                  value={params.osc2Level}
                  min={0}
                  max={1}
                  isModified={isChanged('osc2Level')}
                  onReset={() => setField('osc2Level', baseParams.osc2Level)}
                  display={`${Math.round(params.osc2Level * 100)}%`}
                  onChange={(v) => setField('osc2Level', v)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-white/5">
              <SliderControl
                label="FM Index"
                value={params.fmIndex}
                min={0}
                max={600}
                step={5}
                accent="cyan"
                isModified={isChanged('fmIndex', 4)}
                onReset={() => setField('fmIndex', baseParams.fmIndex)}
                display={`${Math.round(params.fmIndex)} Hz`}
                onChange={(v) => setField('fmIndex', v)}
              />
              <SliderControl
                label="FM Ratio"
                value={params.fmRatio}
                min={0.5}
                max={8}
                step={0.1}
                accent="cyan"
                isModified={isChanged('fmRatio', 0.05)}
                onReset={() => setField('fmRatio', baseParams.fmRatio)}
                display={`${params.fmRatio.toFixed(1)}×`}
                onChange={(v) => setField('fmRatio', v)}
              />
              <SliderControl
                label="Sub Osc"
                value={params.subLevel}
                min={0}
                max={0.8}
                isModified={isChanged('subLevel')}
                onReset={() => setField('subLevel', baseParams.subLevel)}
                display={`${Math.round(params.subLevel * 100)}%`}
                onChange={(v) => setField('subLevel', v)}
              />
              <SliderControl
                label="Noise"
                value={params.noiseLevel}
                min={0}
                max={0.45}
                isModified={isChanged('noiseLevel')}
                onReset={() => setField('noiseLevel', baseParams.noiseLevel)}
                display={`${Math.round(params.noiseLevel * 100)}%`}
                onChange={(v) => setField('noiseLevel', v)}
              />
            </div>
          </section>
        )}

        {/* MODULE 2: FILTER & ENVELOPES */}
        {(rackTab === 'all' || rackTab === 'flt') && (
          <section className="rounded-xl border border-[#f0a84b]/15 bg-[#161310] p-3.5 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <header className="flex items-center justify-between border-b border-white/6 pb-2">
                <h3 className="font-mono-tech text-[11px] uppercase tracking-widest text-[#f0a84b]">
                  02 · Filter &amp; ADSR
                </h3>
                <div className="flex gap-1" role="group" aria-label="Filter topology">
                  {FILTERS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      aria-pressed={params.filterType === f.value}
                      onClick={() => setField('filterType', f.value)}
                      className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] transition ${
                        params.filterType === f.value
                          ? 'bg-[#e07a5f] text-[#0e0c0a] font-semibold'
                          : 'bg-white/5 text-[#b5a898] hover:text-[#f3ece0]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </header>

              <SliderControl
                label="Filter Cutoff"
                value={cutoffToSlider(params.filterCutoff)}
                min={0}
                max={1}
                step={0.005}
                isModified={isChanged('filterCutoff', 30)}
                onReset={() => setField('filterCutoff', baseParams.filterCutoff)}
                display={
                  params.filterCutoff >= 1000
                    ? `${(params.filterCutoff / 1000).toFixed(2)} kHz`
                    : `${Math.round(params.filterCutoff)} Hz`
                }
                onChange={(v) => setField('filterCutoff', sliderToCutoff(v))}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <SliderControl
                  label="Resonance"
                  value={params.filterResonance}
                  min={0.5}
                  max={16}
                  step={0.1}
                  isModified={isChanged('filterResonance', 0.15)}
                  onReset={() => setField('filterResonance', baseParams.filterResonance)}
                  display={`Q ${params.filterResonance.toFixed(1)}`}
                  onChange={(v) => setField('filterResonance', v)}
                />
                <SliderControl
                  label="Filter Env"
                  value={params.filterEnvAmount}
                  min={-4000}
                  max={7500}
                  step={50}
                  isModified={isChanged('filterEnvAmount', 35)}
                  onReset={() => setField('filterEnvAmount', baseParams.filterEnvAmount)}
                  display={formatFilterEnv(params.filterEnvAmount)}
                  onChange={(v) => setField('filterEnvAmount', v)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/5">
                <SliderControl
                  label="Attack"
                  value={params.ampAttack}
                  min={0.004}
                  max={2.0}
                  step={0.004}
                  isModified={isChanged('ampAttack')}
                  onReset={() => setField('ampAttack', baseParams.ampAttack)}
                  display={
                    params.ampAttack < 0.1
                      ? `${Math.round(params.ampAttack * 1000)} ms`
                      : `${params.ampAttack.toFixed(2)} s`
                  }
                  onChange={(v) => setField('ampAttack', v)}
                />
                <SliderControl
                  label="Decay"
                  value={params.ampDecay}
                  min={0.02}
                  max={2.5}
                  step={0.01}
                  isModified={isChanged('ampDecay')}
                  onReset={() => setField('ampDecay', baseParams.ampDecay)}
                  display={`${params.ampDecay.toFixed(2)} s`}
                  onChange={(v) => setField('ampDecay', v)}
                />
                <SliderControl
                  label="Sustain"
                  value={params.ampSustain}
                  min={0}
                  max={1}
                  isModified={isChanged('ampSustain')}
                  onReset={() => setField('ampSustain', baseParams.ampSustain)}
                  display={`${Math.round(params.ampSustain * 100)}%`}
                  onChange={(v) => setField('ampSustain', v)}
                />
                <SliderControl
                  label="Release"
                  value={params.ampRelease}
                  min={0.03}
                  max={3.8}
                  step={0.02}
                  isModified={isChanged('ampRelease')}
                  onReset={() => setField('ampRelease', baseParams.ampRelease)}
                  display={`${params.ampRelease.toFixed(2)} s`}
                  onChange={(v) => setField('ampRelease', v)}
                />
              </div>
            </div>

            <AdsrCurveVisualizer
              attack={params.ampAttack}
              decay={params.ampDecay}
              sustain={params.ampSustain}
              release={params.ampRelease}
            />
          </section>
        )}

        {/* MODULE 3: MODULATION & STEREO FX */}
        {(rackTab === 'all' || rackTab === 'fx') && (
          <section className="rounded-xl border border-[#f0a84b]/15 bg-[#161310] p-3.5 space-y-3">
            <header className="flex items-center justify-between gap-2 border-b border-white/6 pb-2">
              <h3 className="font-mono-tech text-[11px] uppercase tracking-widest text-[#f0a84b] whitespace-nowrap">
                03 · LFO &amp; FX
              </h3>
              <div className="flex gap-1" role="group" aria-label="LFO modulation target">
                {LFO_TARGETS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    aria-pressed={params.lfoTarget === t.value}
                    onClick={() => setField('lfoTarget', t.value)}
                    className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] transition ${
                      params.lfoTarget === t.value
                        ? 'bg-[#67c8e5] text-[#0e0c0a] font-semibold'
                        : 'bg-white/5 text-[#b5a898] hover:text-[#f3ece0]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </header>

            <div className="grid grid-cols-2 gap-2.5">
              <SliderControl
                label="LFO Rate"
                value={params.lfoRate}
                min={0.1}
                max={16}
                step={0.1}
                accent="cyan"
                isModified={isChanged('lfoRate', 0.1)}
                onReset={() => setField('lfoRate', baseParams.lfoRate)}
                display={`${params.lfoRate.toFixed(1)} Hz`}
                onChange={(v) => setField('lfoRate', v)}
              />
              <SliderControl
                label="LFO Depth"
                value={params.lfoDepth}
                min={0}
                max={1}
                accent="cyan"
                isModified={isChanged('lfoDepth')}
                onReset={() => setField('lfoDepth', baseParams.lfoDepth)}
                display={`${Math.round(params.lfoDepth * 100)}%`}
                onChange={(v) => setField('lfoDepth', v)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/5">
              <SliderControl
                label="Drive"
                value={params.drive}
                min={0}
                max={1}
                isModified={isChanged('drive')}
                onReset={() => setField('drive', baseParams.drive)}
                display={`${Math.round(params.drive * 100)}%`}
                onChange={(v) => setField('drive', v)}
              />
              <SliderControl
                label="Chorus"
                value={params.chorusDepth}
                min={0}
                max={1}
                accent="cyan"
                isModified={isChanged('chorusDepth')}
                onReset={() => setField('chorusDepth', baseParams.chorusDepth)}
                display={`${Math.round(params.chorusDepth * 100)}%`}
                onChange={(v) => setField('chorusDepth', v)}
              />
              <SliderControl
                label="Delay"
                value={params.delayMix}
                min={0}
                max={0.65}
                accent="cyan"
                isModified={isChanged('delayMix')}
                onReset={() => setField('delayMix', baseParams.delayMix)}
                display={`${Math.round(params.delayMix * 100)}%`}
                onChange={(v) => setField('delayMix', v)}
              />
              <SliderControl
                label="Delay Time"
                value={params.delayTime}
                min={0.06}
                max={0.75}
                step={0.01}
                accent="cyan"
                isModified={isChanged('delayTime')}
                onReset={() => setField('delayTime', baseParams.delayTime)}
                display={`${Math.round(params.delayTime * 1000)} ms`}
                onChange={(v) => setField('delayTime', v)}
              />
              <SliderControl
                label="Reverb"
                value={params.reverbMix}
                min={0}
                max={0.75}
                accent="cyan"
                isModified={isChanged('reverbMix')}
                onReset={() => setField('reverbMix', baseParams.reverbMix)}
                display={`${Math.round(params.reverbMix * 100)}%`}
                onChange={(v) => setField('reverbMix', v)}
              />
              <SliderControl
                label="Reverb Tail"
                value={params.reverbDecay}
                min={0.4}
                max={5.0}
                step={0.1}
                accent="cyan"
                isModified={isChanged('reverbDecay', 0.1)}
                onReset={() => setField('reverbDecay', baseParams.reverbDecay)}
                display={`${params.reverbDecay.toFixed(1)} s`}
                onChange={(v) => setField('reverbDecay', v)}
              />
            </div>
          </section>
        )}
      </div>

      {/* MODULE 4: 16-STEP GROOVE SEQUENCER */}
      <section className="rounded-xl border border-white/10 bg-[#161310] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-widest text-[#f0a84b]">
              04 · 16-Step Sequencer
            </h3>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono-tech text-[#c5b9aa]">
              <label className="flex items-center gap-1.5">
                <span>BPM</span>
                <input
                  type="range"
                  min={68}
                  max={164}
                  step={1}
                  value={params.bpm}
                  onChange={(e) => setField('bpm', Number(e.target.value))}
                  style={{ '--fill-pct': `${bpmPct.toFixed(1)}%` } as CSSProperties}
                  className="synth-slider w-20"
                />
                <span className="text-[#f3ece0] w-7 tabular-nums">{params.bpm}</span>
              </label>
              <label className="flex items-center gap-1.5">
                <span>Swing</span>
                <input
                  type="range"
                  min={0}
                  max={0.4}
                  step={0.02}
                  value={params.swing}
                  onChange={(e) => setField('swing', Number(e.target.value))}
                  style={{ '--fill-pct': `${swingPct.toFixed(1)}%` } as CSSProperties}
                  className="synth-slider cyan-thumb w-16"
                />
                <span className="text-[#f3ece0] w-8 tabular-nums">
                  {Math.round(params.swing * 100)}%
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={randomizeGroove}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-mono-tech text-[#d8ccbc] transition"
              title="Generate a musical minor-scale groove"
            >
              <Shuffle className="w-3 h-3 text-[#f0a84b]" />
              Inspire Riff
            </button>
            <button
              type="button"
              onClick={clearGroove}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-mono-tech text-[#b5a898] hover:text-[#f3ece0] transition"
              title="Clear all 16 steps"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>
        </div>

        {/* 4 cols on mobile -> 8 cols on tablet -> 16 cols on desktop: zero overflow! */}
        <div className="grid grid-cols-4 sm:grid-cols-8 xl:grid-cols-16 gap-1.5">
          {params.steps.map((step, idx) => {
            const isCurrent = isPlaying && activeStep === idx
            const beatGroup = Math.floor(idx / 4) % 2 === 0
            return (
              <div
                key={idx}
                className={`rounded-lg border p-1 flex flex-col items-center gap-1 min-w-0 transition ${
                  isCurrent
                    ? 'border-[#58d68d] bg-[#58d68d]/15 shadow-[0_0_10px_rgba(88,214,141,0.28)]'
                    : step.active
                      ? step.accent
                        ? 'border-[#e07a5f]/70 bg-[#e07a5f]/20'
                        : 'border-[#f0a84b]/55 bg-[#f0a84b]/15'
                      : beatGroup
                        ? 'border-white/8 bg-[#120f0c]'
                        : 'border-white/6 bg-[#181410]'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={step.active}
                  onClick={() => toggleStep(idx)}
                  aria-label={`Toggle step ${idx + 1} (${midiToNoteName(step.note)})`}
                  className={`w-full h-6 xl:h-5 rounded text-[10px] font-mono-tech font-semibold transition ${
                    step.active
                      ? step.accent
                        ? 'bg-[#e07a5f] text-[#0e0c0a]'
                        : 'bg-[#f0a84b] text-[#0e0c0a]'
                      : 'bg-white/6 text-[#a89c8d] hover:bg-white/12'
                  }`}
                >
                  {idx + 1}
                </button>
                <button
                  type="button"
                  aria-pressed={step.accent}
                  onClick={() => toggleAccent(idx)}
                  className={`w-full text-center font-mono-tech text-[10px] xl:text-[9px] leading-tight rounded py-0.5 transition ${
                    step.active
                      ? step.accent
                        ? 'text-[#ffd0c2] font-semibold'
                        : 'text-[#f3ece0]'
                      : 'text-[#9a8d7e]'
                  }`}
                  title="Click note to toggle accent"
                  aria-label={`Step ${idx + 1} note ${midiToNoteName(step.note)}, ${step.accent ? 'accented' : 'normal'}`}
                >
                  {midiToNoteName(step.note)}
                </button>
                <div className="flex items-center justify-center gap-1 w-full">
                  <button
                    type="button"
                    onClick={() => cycleStepNote(idx, -1)}
                    className="flex-1 min-h-[22px] xl:min-h-[18px] rounded bg-white/5 hover:bg-white/12 text-[10px] text-[#b5a898] hover:text-[#fff6e5] leading-none"
                    aria-label={`Lower step ${idx + 1} pitch`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => cycleStepNote(idx, 1)}
                    className="flex-1 min-h-[22px] xl:min-h-[18px] rounded bg-white/5 hover:bg-white/12 text-[10px] text-[#b5a898] hover:text-[#fff6e5] leading-none"
                    aria-label={`Raise step ${idx + 1} pitch`}
                  >
                    +
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* INTERACTIVE 1.5-OCTAVE (18-KEY) PLAYABLE KEYBOARD */}
      <section className="rounded-xl border border-white/10 bg-[#161310] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-[11px] font-mono-tech text-[#c5b9aa]">
            <Volume2 className="w-3.5 h-3.5 text-[#f0a84b]" />
            <span>1.5-Octave (18-Key) Keyboard</span>
            <span className="hidden sm:inline text-[#9a8d7e]">
              (Keys A–&apos; or click / tap)
            </span>
          </div>
          <div className="flex items-center gap-1 font-mono-tech text-[10px]">
            <span className="text-[#a89c8d]">Octave</span>
            <button
              type="button"
              aria-label="Lower keyboard octave"
              onClick={() => {
                releaseAllHeldNotes()
                setOctave((o) => Math.max(2, o - 1))
              }}
              className="px-2 py-0.5 rounded bg-white/6 hover:bg-white/12 text-[#f3ece0]"
            >
              −
            </button>
            <span className="px-1.5 text-[#f0a84b] tabular-nums">C{octave}</span>
            <button
              type="button"
              aria-label="Raise keyboard octave"
              onClick={() => {
                releaseAllHeldNotes()
                setOctave((o) => Math.min(5, o + 1))
              }}
              className="px-2 py-0.5 rounded bg-white/6 hover:bg-white/12 text-[#f3ece0]"
            >
              +
            </button>
          </div>
        </div>

        <div className="relative flex h-[80px] select-none touch-none rounded-lg overflow-hidden border border-black/60">
          {whiteKeys.map((k) => {
            const midi = baseMidi + k.offset
            const noteName = midiToNoteName(midi)
            const active = heldNotes.has(midi)
            const hasSharp = KEYBOARD_KEYS.find((bk) => bk.black && bk.offset === k.offset + 1)
            const sharpMidi = hasSharp ? baseMidi + hasSharp.offset : -1
            const sharpNoteName = hasSharp ? midiToNoteName(sharpMidi) : ''
            const sharpActive = hasSharp ? heldNotes.has(sharpMidi) : false

            const releaseNote = (targetMidi: number) => {
              onNoteOff(targetMidi)
              setHeldNotes((prev) => {
                if (!prev.has(targetMidi)) return prev
                const next = new Set(prev)
                next.delete(targetMidi)
                return next
              })
            }

            return (
              <div key={k.offset} className="relative flex-1 h-full">
                <button
                  type="button"
                  aria-label={`Play ${noteName} (key ${k.keyLabel})`}
                  onPointerDown={() => {
                    onNoteOn(midi)
                    setHeldNotes((prev) => new Set(prev).add(midi))
                  }}
                  onPointerUp={() => releaseNote(midi)}
                  onPointerCancel={() => releaseNote(midi)}
                  onPointerLeave={() => {
                    if (heldNotes.has(midi)) releaseNote(midi)
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                      e.preventDefault()
                      onNoteOn(midi)
                      setHeldNotes((prev) => new Set(prev).add(midi))
                    }
                  }}
                  onKeyUp={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      releaseNote(midi)
                    }
                  }}
                  onBlur={() => {
                    if (heldNotes.has(midi)) releaseNote(midi)
                  }}
                  className={`w-full h-full border-r border-[#1a1510] flex flex-col justify-end items-center pb-1 transition ${
                    active
                      ? 'bg-[#f0a84b] text-[#0e0c0a]'
                      : 'bg-[#ede5d8] hover:bg-[#f7f1e6] text-[#4c4237]'
                  }`}
                >
                  <span className="font-mono-tech text-[9px] opacity-80 leading-none">
                    {noteName}
                  </span>
                  <span className="font-mono-tech text-[10px] font-semibold leading-tight">
                    {k.keyLabel}
                  </span>
                </button>

                {hasSharp && (
                  <button
                    type="button"
                    aria-label={`Play ${sharpNoteName} (key ${hasSharp.keyLabel})`}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onNoteOn(sharpMidi)
                      setHeldNotes((prev) => new Set(prev).add(sharpMidi))
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation()
                      releaseNote(sharpMidi)
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation()
                      releaseNote(sharpMidi)
                    }}
                    onPointerLeave={() => {
                      if (heldNotes.has(sharpMidi)) releaseNote(sharpMidi)
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                        e.preventDefault()
                        e.stopPropagation()
                        onNoteOn(sharpMidi)
                        setHeldNotes((prev) => new Set(prev).add(sharpMidi))
                      }
                    }}
                    onKeyUp={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        e.stopPropagation()
                        releaseNote(sharpMidi)
                      }
                    }}
                    onBlur={() => {
                      if (heldNotes.has(sharpMidi)) releaseNote(sharpMidi)
                    }}
                    className={`absolute top-0 -right-[32%] z-10 w-[64%] h-[56%] rounded-b-md border border-black flex flex-col justify-end items-center pb-1 transition ${
                      sharpActive
                        ? 'bg-[#e07a5f] text-[#0e0c0a]'
                        : 'bg-[#1f1a16] hover:bg-[#2e261f] text-[#c5b9aa]'
                    }`}
                  >
                    <span className="font-mono-tech text-[9px]">{hasSharp.keyLabel}</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
