export type OscType = 'sine' | 'sawtooth' | 'square' | 'triangle' | 'noise'
export type FilterType = 'lowpass' | 'highpass' | 'bandpass'
export type LfoTarget = 'filter' | 'amp' | 'pan'
export type LfoShape = 'sine' | 'square' | 'triangle' | 'sawtooth'
export type StepCount = 16 | 32 | 64
export type TrackKind = 'synth' | 'drum'
export type EditMode = 'note' | 'vel' | 'prob'

export interface Adsr {
  attack: number
  decay: number
  sustain: number
  release: number
}

export interface OscParams {
  on: boolean
  type: OscType
  level: number
  detune: number
  octave: number
}

export interface SynthParams {
  osc1: OscParams
  osc2: OscParams
  unison: number
  spread: number
  glide: number
  ampEnv: Adsr
  filter: { type: FilterType; cutoff: number; q: number; envAmount: number }
  filterEnv: Adsr
  lfo: { on: boolean; rate: number; amount: number; target: LfoTarget; shape: LfoShape }
  fx: {
    distortion: { on: boolean; amount: number }
    bitcrush: { on: boolean; bits: number }
    chorus: { on: boolean; rate: number; depth: number; mix: number }
    delay: { on: boolean; time: number; feedback: number; mix: number }
    reverb: { on: boolean; decay: number; mix: number }
  }
}

export interface NoteEvent {
  id: string
  pitch: number
  start: number
  length: number
  velocity: number
  probability: number
}

export interface DrumStep {
  on: boolean
  velocity: number
  probability: number
}

export interface TrackPattern {
  length: StepCount
  notes: NoteEvent[]
  drums: DrumStep[][]
}

export interface Track {
  id: string
  name: string
  color: string
  kind: TrackKind
  muted: boolean
  solo: boolean
  volume: number
  pan: number
  synth: SynthParams
}

export interface Pattern {
  id: string
  name: string
  tracks: Record<string, TrackPattern>
}

export interface MasterFx {
  eq: { low: number; mid: number; high: number }
  comp: { on: boolean; threshold: number; ratio: number; attack: number; release: number }
  limiter: { on: boolean; threshold: number }
  volume: number
}

export interface Project {
  version: 1
  name: string
  bpm: number
  swing: number
  humanize: number
  loop: boolean
  metronome: boolean
  countIn: boolean
  tracks: Track[]
  patterns: Pattern[]
  chain: number[]
  chainOn: boolean
  master: MasterFx
}

export const DRUM_LANES = ['Kick', 'Snare', 'CH', 'OH', 'Clap', 'Tom', 'Perc', 'FX'] as const
export const NUM_DRUM_LANES = 8
export const MAX_STEPS = 64
export const NUM_PATTERNS = 8
