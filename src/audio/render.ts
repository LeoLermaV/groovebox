import * as Tone from 'tone'
import { MasterChain, TrackChain } from './chains'
import type { Project } from '../types'

function encodeWav(buffers: Float32Array[], sampleRate: number): Blob {
  const numChannels = buffers.length
  const numFrames = buffers[0].length
  const bytesPerSample = 2
  const dataSize = numFrames * numChannels * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true)
  view.setUint16(32, numChannels * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, buffers[ch][i]))
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export async function renderPatternToWav(project: Project, patternIndex: number, loops = 2): Promise<Blob> {
  const pattern = project.patterns[patternIndex]
  const patternLen = Math.max(16, ...project.tracks.map((t) => pattern.tracks[t.id]?.length ?? 16))
  const stepDur = 60 / project.bpm / 4
  const renderDur = patternLen * stepDur * loops + 1.5

  const toneBuffer = await Tone.Offline(async ({ transport }) => {
    const master = new MasterChain(Tone.getDestination())
    master.apply(project.master)
    const chains = new Map<string, TrackChain>()
    for (const t of project.tracks) chains.set(t.id, new TrackChain(t, master.input))
    await Promise.all([...chains.values()].map((c) => c.ready))

    for (let loop = 0; loop < loops; loop++) {
      for (let step = 0; step < patternLen; step++) {
        const baseTime = (loop * patternLen + step) * stepDur
        for (const track of project.tracks) {
          const tp = pattern.tracks[track.id]
          const chain = chains.get(track.id)
          if (!tp || !chain) continue
          const local = step % tp.length
          let time = baseTime
          if (local % 2 === 1) time += project.swing * stepDur * 0.5
          if (project.humanize > 0) time += Math.random() * project.humanize * 0.02

          if (track.kind === 'drum') {
            for (let lane = 0; lane < tp.drums.length; lane++) {
              const s = tp.drums[lane][local]
              if (!s?.on) continue
              if (s.probability < 1 && Math.random() >= s.probability) continue
              transport.schedule((t) => chain.triggerDrum(lane, t, s.velocity), time)
            }
          } else {
            for (const n of tp.notes) {
              if (n.start !== local) continue
              if (n.probability < 1 && Math.random() >= n.probability) continue
              const dur = Math.max(n.length * stepDur * 0.95, 0.03)
              transport.schedule((t) => chain.triggerNote(n.pitch, dur, t, n.velocity), time)
            }
          }
        }
      }
    }
    transport.start(0)
  }, renderDur, 2, 44100)

  const channels = [toneBuffer.getChannelData(0), toneBuffer.getChannelData(1) ?? toneBuffer.getChannelData(0)]
  return encodeWav(channels, 44100)
}
