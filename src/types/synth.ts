export type WaveformType = 'sawtooth' | 'square' | 'triangle' | 'sine'
export type FilterType = 'lowpass' | 'bandpass' | 'highpass'
export type LfoTarget = 'cutoff' | 'pitch' | 'fm'
export type PatchCategory = 'bass' | 'lead' | 'pad' | 'pluck' | 'keys' | 'fx' | 'arp'

export interface SequencerStep {
  active: boolean
  /** MIDI note number (36 = C2 .. 84 = C6) */
  note: number
  /** 0.1 .. 1.0 */
  velocity: number
  accent?: boolean
}

export interface SynthPatchParams {
  // Oscillator 1
  osc1Wave: WaveformType
  osc1Detune: number // -40 .. 40 cents
  osc1Level: number // 0 .. 1

  // Oscillator 2
  osc2Wave: WaveformType
  osc2Semi: number // -24 .. 24 semitones
  osc2Detune: number // -40 .. 40 cents
  osc2Level: number // 0 .. 1

  // Sub, FM & Noise
  subLevel: number // 0 .. 0.8
  fmIndex: number // 0 .. 600 Hz
  fmRatio: number // 0.5 .. 8
  noiseLevel: number // 0 .. 0.45

  // Filter
  filterType: FilterType
  filterCutoff: number // 80 .. 14000 Hz
  filterResonance: number // 0.5 .. 16 (probe ZDF clamps internally at 14)
  filterEnvAmount: number // -4000 .. 7500 Hz

  // Amp ADSR (seconds except sustain 0..1)
  ampAttack: number // 0.004 .. 2.0
  ampDecay: number // 0.02 .. 2.5
  ampSustain: number // 0 .. 1
  ampRelease: number // 0.03 .. 3.8

  // Filter ADSR
  fltAttack: number // 0.004 .. 2.0
  fltDecay: number // 0.02 .. 2.5
  fltSustain: number // 0 .. 1

  // LFO
  lfoRate: number // 0.1 .. 16 Hz
  lfoDepth: number // 0 .. 1
  lfoTarget: LfoTarget

  // Stereo FX Rack
  drive: number // 0 .. 1
  chorusDepth: number // 0 .. 1
  delayTime: number // 0.06 .. 0.75 s
  delayFeedback: number // 0 .. 0.72
  delayMix: number // 0 .. 0.65
  reverbDecay: number // 0.4 .. 5.0 s
  reverbMix: number // 0 .. 0.75
  masterGain: number // 0.2 .. 0.9

  // Built-in 16-step pattern
  bpm: number // 68 .. 164
  swing: number // 0 .. 0.4
  steps: SequencerStep[]
}

export interface TimbreAxes {
  warmth: number // 0 .. 100
  brightness: number // 0 .. 100
  punch: number // 0 .. 100
  shimmer: number // 0 .. 100
  grit: number // 0 .. 100
  space: number // 0 .. 100
  atlasX: number // -1 .. 1 (Warm/Dark -> Bright/Glassy)
  atlasY: number // -1 .. 1 (Tight/Percussive -> Lush/Ambient)
}

export interface AcousticFingerprint {
  vector: number[] // length 32, mean-centered and L2 unit-normalized
  axes: TimbreAxes
  computeMs: number
  peakDb: number
  spectralCentroidHz: number
  /** 512-sample mid-sustain slice from the single deterministic DSP probe */
  previewWave: Float32Array
  /** 48 log-spaced FFT magnitude bars (0..1) directly from the probe Radix-2 FFT */
  previewSpectrum: number[]
}

export interface ParamDiffEntry {
  key: string
  label: string
  from: string | number
  to: string | number
  deltaText: string
  /** Normalized perceptual magnitude (higher = more audibly significant change) */
  impact: number
}

export interface PatchRecord {
  id: string
  slug: string
  owner_id: string
  author_name: string
  title: string
  description: string
  category: PatchCategory
  tags: string[]
  parent_id: string | null
  root_id: string | null
  lineage: string // PostgreSQL ltree path e.g. 'analog_horizon.sub_pluck'
  generation: number
  studio_id: string | null
  is_public: boolean
  is_system: boolean
  params: SynthPatchParams
  param_diff: Record<string, { from: string | number; to: string | number }>
  acoustic_vec?: string | number[]
  timbre_axes: TimbreAxes
  play_count: number
  fork_count: number
  star_count: number
  created_at: string
  updated_at: string
}

export interface SimilarPatchResult extends PatchRecord {
  similarity: number // 0 .. 1 cosine similarity
}

export interface SearchPatchResult extends PatchRecord {
  rrf_score: number
  text_rank?: number
  trgm_sim?: number
  vec_sim?: number
}

export interface StudioRecord {
  id: string
  slug: string
  name: string
  description: string
  invite_code: string
  owner_id: string
  created_at: string
  member_count?: number
  patch_count?: number
}

export interface StudioMemberRecord {
  studio_id: string
  user_id: string
  display_name: string
  role: 'owner' | 'collaborator'
  joined_at: string
}

export interface AtlasSummary {
  public_patches: number
  root_trees: number
  max_generation: number
  total_forks: number
  total_stars: number
  total_plays: number
}

export interface AuthUser {
  id: string
  email: string
  name: string
}

export interface BackendTelemetry {
  mode: 'amplify-cloud' | 'local-pglite' | 'offline-preview'
  endpoint: string
  lastRpcName: string | null
  lastRpcMs: number | null
  rlsRole: 'anon' | 'authenticated'
  extensions: string[]
}
