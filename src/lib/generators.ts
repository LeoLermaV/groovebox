import type { DrumStep, NoteEvent, SynthParams, StepCount } from '../types'
import { defaultSynth } from './presets'
import { uid, clamp } from './util'

export type DrumStyle = 'house' | 'techno' | 'hiphop' | 'breaks' | 'dnb'
export const DRUM_STYLES: DrumStyle[] = ['house', 'techno', 'hiphop', 'breaks', 'dnb']

// Per-lane hit probability for each 16th of a bar. Lanes: kick, snare, ch, oh, clap, tom, perc, fx
const STYLE_WEIGHTS: Record<DrumStyle, number[][]> = {
  house: [
    [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0.1],
    [0, 0, 0, 0, 0.15, 0, 0, 0, 0, 0, 0, 0, 0.15, 0, 0, 0],
    [0.4, 0, 0.9, 0, 0.4, 0, 0.9, 0, 0.4, 0, 0.9, 0, 0.4, 0, 0.9, 0.2],
    [0, 0, 0.85, 0, 0, 0, 0.85, 0, 0, 0, 0.85, 0, 0, 0, 0.85, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.1],
    [0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0.15, 0],
    [0, 0.2, 0, 0, 0, 0, 0.3, 0, 0, 0.2, 0, 0, 0, 0.3, 0, 0],
    [0.05, 0, 0, 0, 0, 0, 0, 0.05, 0, 0, 0, 0, 0, 0, 0, 0.1],
  ],
  techno: [
    [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    [0, 0, 0, 0, 0.2, 0, 0, 0.1, 0, 0, 0, 0, 0.2, 0, 0, 0],
    [0.8, 0.3, 0.8, 0.3, 0.8, 0.3, 0.8, 0.3, 0.8, 0.3, 0.8, 0.3, 0.8, 0.3, 0.8, 0.3],
    [0, 0, 0.7, 0, 0, 0, 0.7, 0, 0, 0, 0.7, 0, 0, 0, 0.7, 0],
    [0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0],
    [0, 0, 0, 0, 0, 0.15, 0, 0, 0, 0, 0.15, 0, 0, 0, 0, 0.2],
    [0.15, 0, 0.25, 0, 0.15, 0, 0.25, 0, 0.15, 0, 0.25, 0, 0.15, 0, 0.25, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0.08, 0, 0, 0, 0, 0, 0, 0.15],
  ],
  hiphop: [
    [1, 0, 0, 0.25, 0, 0, 0.5, 0, 0.3, 0.4, 0, 0, 0.2, 0, 0.3, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.15],
    [0.9, 0, 0.5, 0, 0.9, 0, 0.5, 0.3, 0.9, 0, 0.5, 0, 0.9, 0.3, 0.5, 0],
    [0, 0, 0, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 0, 0, 0.3, 0],
    [0, 0, 0, 0, 0.3, 0, 0, 0, 0, 0, 0, 0, 0.3, 0, 0, 0],
    [0, 0, 0.1, 0, 0, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0.2],
    [0, 0.15, 0, 0, 0, 0, 0.2, 0, 0, 0, 0.15, 0, 0, 0.2, 0, 0],
    [0.05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.05, 0, 0, 0, 0],
  ],
  breaks: [
    [1, 0, 0, 0, 0, 0, 0.6, 0, 0, 0.5, 0, 0, 0, 0, 0.3, 0],
    [0, 0, 0, 0, 1, 0, 0, 0.3, 0, 0.2, 0, 0, 1, 0, 0, 0.3],
    [0.8, 0.4, 0.8, 0.4, 0.8, 0.4, 0.8, 0.4, 0.8, 0.4, 0.8, 0.4, 0.8, 0.4, 0.8, 0.4],
    [0, 0, 0.4, 0, 0, 0, 0.4, 0, 0, 0, 0.4, 0, 0, 0, 0.5, 0],
    [0, 0, 0, 0, 0.4, 0, 0, 0, 0, 0, 0, 0, 0.4, 0, 0, 0],
    [0, 0, 0, 0.2, 0, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 0.25, 0],
    [0, 0.25, 0, 0, 0, 0.3, 0, 0, 0, 0.25, 0, 0, 0, 0.3, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.1],
  ],
  dnb: [
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0.25, 0, 0, 1, 0, 0, 0.2],
    [0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5],
    [0, 0, 0.3, 0, 0, 0, 0.3, 0, 0, 0, 0.3, 0, 0, 0, 0.4, 0],
    [0, 0, 0, 0, 0.2, 0, 0, 0, 0, 0, 0, 0, 0.2, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.15, 0, 0, 0, 0, 0.15, 0, 0, 0, 0.2],
    [0, 0.2, 0, 0.15, 0, 0, 0.2, 0, 0, 0.2, 0, 0, 0, 0, 0.25, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0, 0.12],
  ],
}

export function generateDrums(style: DrumStyle, length: StepCount): DrumStep[][] {
  const weights = STYLE_WEIGHTS[style]
  return weights.map((laneWeights, lane) => {
    const steps: DrumStep[] = []
    for (let i = 0; i < 64; i++) {
      const w = i < length ? laneWeights[i % 16] : 0
      const on = Math.random() < w
      const accent = i % 4 === 0
      steps.push({
        on,
        velocity: on ? clamp((accent ? 1 : 0.7) - Math.random() * 0.2, 0.2, 1) : 0.8,
        probability: on && lane >= 2 && Math.random() < 0.25 ? 0.6 + Math.random() * 0.3 : 1,
      })
    }
    return steps
  })
}

const SCALES: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentMinor: [0, 3, 5, 7, 10],
}

export function generateNotes(length: StepCount, root = 48): NoteEvent[] {
  const scaleNames = Object.keys(SCALES)
  const scale = SCALES[scaleNames[Math.floor(Math.random() * scaleNames.length)]]
  const notes: NoteEvent[] = []
  const density = 0.3 + Math.random() * 0.3
  let step = 0
  while (step < length) {
    if (Math.random() < density) {
      const degree = Math.floor(Math.random() * scale.length)
      const octave = Math.random() < 0.2 ? 12 : 0
      const len = [1, 1, 1, 2, 2, 4][Math.floor(Math.random() * 6)]
      notes.push({
        id: uid(),
        pitch: clamp(root + scale[degree] + octave, 24, 96),
        start: step,
        length: Math.min(len, length - step),
        velocity: clamp(0.6 + Math.random() * 0.4, 0, 1),
        probability: Math.random() < 0.15 ? 0.7 : 1,
      })
      step += len
    } else {
      step += 1
    }
  }
  return notes
}

const OSC_TYPES = ['sine', 'sawtooth', 'square', 'triangle'] as const

export function randomPatch(): SynthParams {
  const p = defaultSynth()
  const rnd = (min: number, max: number) => min + Math.random() * (max - min)
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)]
  p.osc1 = { on: true, type: pick(OSC_TYPES), level: rnd(0.6, 0.9), detune: 0, octave: pick([-1, 0, 0, 0]) }
  p.osc2 = {
    on: Math.random() < 0.6,
    type: pick(OSC_TYPES),
    level: rnd(0.2, 0.6),
    detune: pick([-12, -7, 0, 3, 5, 7, 12]),
    octave: pick([-1, 0, 1]),
  }
  p.unison = pick([1, 1, 2, 3, 4])
  p.spread = rnd(10, 60)
  p.glide = Math.random() < 0.2 ? rnd(0.02, 0.12) : 0
  p.ampEnv = { attack: rnd(0.001, 0.4), decay: rnd(0.05, 0.6), sustain: rnd(0, 0.9), release: rnd(0.05, 1.2) }
  p.filter = {
    type: pick(['lowpass', 'lowpass', 'lowpass', 'highpass', 'bandpass']),
    cutoff: rnd(200, 9000),
    q: rnd(0.5, 6),
    envAmount: Math.random() < 0.6 ? rnd(0.3, 2.5) : 0,
  }
  p.filterEnv = { attack: rnd(0.001, 0.3), decay: rnd(0.05, 0.5), sustain: rnd(0, 0.6), release: rnd(0.05, 0.8) }
  p.lfo = {
    on: Math.random() < 0.4,
    rate: rnd(0.2, 8),
    amount: rnd(0.1, 0.6),
    target: pick(['filter', 'amp', 'pan']),
    shape: pick(['sine', 'triangle', 'square', 'sawtooth']),
  }
  p.fx.distortion = { on: Math.random() < 0.25, amount: rnd(0.1, 0.5) }
  p.fx.bitcrush = { on: Math.random() < 0.15, bits: pick([4, 6, 8]) }
  p.fx.chorus = { on: Math.random() < 0.35, rate: rnd(0.5, 3), depth: rnd(0.2, 0.8), mix: rnd(0.2, 0.5) }
  p.fx.delay = { on: Math.random() < 0.45, time: pick([0.125, 0.25, 0.375, 0.5]), feedback: rnd(0.2, 0.55), mix: rnd(0.15, 0.4) }
  p.fx.reverb = { on: Math.random() < 0.5, decay: rnd(1, 5), mix: rnd(0.15, 0.45) }
  return p
}
