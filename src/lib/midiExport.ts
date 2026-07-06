import type { Project } from '../types'

const TPQ = 96
const TICKS_PER_STEP = TPQ / 4
const GM_LANE_NOTES = [36, 38, 42, 46, 39, 45, 37, 49]

function vlq(value: number): number[] {
  const bytes = [value & 0x7f]
  let v = value >> 7
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80)
    v >>= 7
  }
  return bytes
}

function str(s: string): number[] {
  return [...s].map((c) => c.charCodeAt(0))
}

function u32(v: number): number[] {
  return [(v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]
}

function u16(v: number): number[] {
  return [(v >> 8) & 0xff, v & 0xff]
}

interface MidiEvent {
  tick: number
  data: number[]
}

function trackChunk(events: MidiEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick)
  const body: number[] = []
  let lastTick = 0
  for (const e of sorted) {
    body.push(...vlq(e.tick - lastTick), ...e.data)
    lastTick = e.tick
  }
  body.push(...vlq(0), 0xff, 0x2f, 0x00)
  return [...str('MTrk'), ...u32(body.length), ...body]
}

export function exportMidi(project: Project, patternIndex: number): Blob {
  const pattern = project.patterns[patternIndex]
  const chunks: number[] = []
  const trackList = project.tracks

  const tempoEvents: MidiEvent[] = [
    { tick: 0, data: [0xff, 0x51, 0x03, ...(() => {
      const us = Math.round(60_000_000 / project.bpm)
      return [(us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff]
    })()] },
    { tick: 0, data: [0xff, 0x58, 0x04, 4, 2, 24, 8] },
  ]
  chunks.push(...trackChunk(tempoEvents))

  let numTracks = 1
  trackList.forEach((track, idx) => {
    const tp = pattern.tracks[track.id]
    if (!tp) return
    const channel = track.kind === 'drum' ? 9 : (idx >= 9 ? idx + 1 : idx) % 16
    const events: MidiEvent[] = [
      { tick: 0, data: [0xff, 0x03, track.name.length, ...str(track.name)] },
    ]
    if (track.kind === 'drum') {
      tp.drums.forEach((row, lane) => {
        row.slice(0, tp.length).forEach((s, step) => {
          if (!s.on) return
          const tick = step * TICKS_PER_STEP
          const vel = Math.max(1, Math.round(s.velocity * 127))
          events.push({ tick, data: [0x90 | channel, GM_LANE_NOTES[lane], vel] })
          events.push({ tick: tick + TICKS_PER_STEP / 2, data: [0x80 | channel, GM_LANE_NOTES[lane], 0] })
        })
      })
    } else {
      for (const n of tp.notes) {
        const tick = n.start * TICKS_PER_STEP
        const vel = Math.max(1, Math.round(n.velocity * 127))
        events.push({ tick, data: [0x90 | channel, n.pitch, vel] })
        events.push({ tick: tick + n.length * TICKS_PER_STEP, data: [0x80 | channel, n.pitch, 0] })
      }
    }
    if (events.length > 1) {
      chunks.push(...trackChunk(events))
      numTracks++
    }
  })

  const header = [...str('MThd'), ...u32(6), ...u16(1), ...u16(numTracks), ...u16(TPQ)]
  return new Blob([new Uint8Array([...header, ...chunks])], { type: 'audio/midi' })
}
