import type { SynthParams } from '../types'

export function defaultSynth(): SynthParams {
  return {
    osc1: { on: true, type: 'sawtooth', level: 0.8, detune: 0, octave: 0 },
    osc2: { on: false, type: 'square', level: 0.5, detune: 7, octave: 0 },
    unison: 1,
    spread: 20,
    glide: 0,
    ampEnv: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.3 },
    filter: { type: 'lowpass', cutoff: 8000, q: 1, envAmount: 0 },
    filterEnv: { attack: 0.005, decay: 0.25, sustain: 0.4, release: 0.3 },
    lfo: { on: false, rate: 4, amount: 0.3, target: 'filter', shape: 'sine' },
    fx: {
      distortion: { on: false, amount: 0.3 },
      bitcrush: { on: false, bits: 8 },
      chorus: { on: false, rate: 1.5, depth: 0.5, mix: 0.4 },
      delay: { on: false, time: 0.25, feedback: 0.35, mix: 0.25 },
      reverb: { on: false, decay: 2.2, mix: 0.25 },
    },
  }
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

export function mergeSynth(base: SynthParams, patch: DeepPartial<SynthParams>): SynthParams {
  const merge = (a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = { ...a }
    for (const k of Object.keys(b)) {
      const bv = b[k]
      if (bv !== null && typeof bv === 'object' && !Array.isArray(bv)) {
        out[k] = merge((a[k] ?? {}) as Record<string, unknown>, bv as Record<string, unknown>)
      } else if (bv !== undefined) {
        out[k] = bv
      }
    }
    return out
  }
  return merge(base as unknown as Record<string, unknown>, patch as Record<string, unknown>) as unknown as SynthParams
}

function patch(p: DeepPartial<SynthParams>): SynthParams {
  return mergeSynth(defaultSynth(), p)
}

export const SYNTH_PRESETS: Record<string, SynthParams> = {
  'Init': defaultSynth(),
  'Deep Bass': patch({
    osc1: { type: 'sine', octave: -1, level: 0.9 },
    osc2: { on: true, type: 'triangle', octave: -1, detune: 0, level: 0.4 },
    ampEnv: { attack: 0.003, decay: 0.25, sustain: 0.7, release: 0.15 },
    filter: { cutoff: 600, q: 1, envAmount: 1.2 },
    filterEnv: { attack: 0.002, decay: 0.2, sustain: 0.2, release: 0.2 },
  }),
  'Acid Bass': patch({
    osc1: { type: 'sawtooth', octave: -1 },
    glide: 0.06,
    ampEnv: { attack: 0.002, decay: 0.18, sustain: 0.3, release: 0.1 },
    filter: { cutoff: 300, q: 8, envAmount: 2.6 },
    filterEnv: { attack: 0.002, decay: 0.22, sustain: 0.05, release: 0.2 },
    fx: { distortion: { on: true, amount: 0.35 } },
  }),
  'Neon Lead': patch({
    osc1: { type: 'sawtooth' },
    osc2: { on: true, type: 'sawtooth', detune: 12, level: 0.6 },
    unison: 3,
    spread: 28,
    ampEnv: { attack: 0.01, decay: 0.15, sustain: 0.75, release: 0.25 },
    filter: { cutoff: 4500, q: 2, envAmount: 0.8 },
    fx: { delay: { on: true, time: 0.375, feedback: 0.4, mix: 0.3 } },
  }),
  'Glass Pad': patch({
    osc1: { type: 'triangle' },
    osc2: { on: true, type: 'sine', detune: 9, octave: 1, level: 0.45 },
    unison: 4,
    spread: 40,
    ampEnv: { attack: 0.8, decay: 0.6, sustain: 0.8, release: 1.6 },
    filter: { cutoff: 2600, q: 0.7, envAmount: 0 },
    lfo: { on: true, rate: 0.3, amount: 0.25, target: 'filter', shape: 'sine' },
    fx: { chorus: { on: true, rate: 0.8, depth: 0.6, mix: 0.5 }, reverb: { on: true, decay: 4, mix: 0.4 } },
  }),
  'Pluck': patch({
    osc1: { type: 'square', level: 0.7 },
    ampEnv: { attack: 0.002, decay: 0.22, sustain: 0, release: 0.2 },
    filter: { cutoff: 900, q: 1.5, envAmount: 2.2 },
    filterEnv: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.14 },
    fx: { delay: { on: true, time: 0.25, feedback: 0.3, mix: 0.22 } },
  }),
  'EP Keys': patch({
    osc1: { type: 'sine', level: 0.85 },
    osc2: { on: true, type: 'triangle', octave: 1, level: 0.25, detune: 3 },
    ampEnv: { attack: 0.004, decay: 0.6, sustain: 0.35, release: 0.5 },
    filter: { cutoff: 5000, q: 0.6, envAmount: 0.4 },
    fx: { chorus: { on: true, rate: 1.2, depth: 0.4, mix: 0.35 }, reverb: { on: true, decay: 1.8, mix: 0.2 } },
  }),
  'Hoover': patch({
    osc1: { type: 'sawtooth' },
    osc2: { on: true, type: 'square', detune: -19, level: 0.55 },
    unison: 5,
    spread: 55,
    ampEnv: { attack: 0.02, decay: 0.3, sustain: 0.7, release: 0.4 },
    filter: { cutoff: 3000, q: 3, envAmount: 0.6 },
    fx: { distortion: { on: true, amount: 0.25 }, reverb: { on: true, decay: 2.5, mix: 0.3 } },
  }),
  'Noise Riser': patch({
    osc1: { type: 'noise', level: 0.7 },
    ampEnv: { attack: 1.2, decay: 0.4, sustain: 0.8, release: 1.2 },
    filter: { type: 'bandpass', cutoff: 1200, q: 2, envAmount: 2 },
    filterEnv: { attack: 1.4, decay: 0.5, sustain: 0.8, release: 1 },
    lfo: { on: true, rate: 6, amount: 0.4, target: 'pan', shape: 'sine' },
    fx: { reverb: { on: true, decay: 3.5, mix: 0.45 } },
  }),
}

export const PRESET_NAMES = Object.keys(SYNTH_PRESETS)
