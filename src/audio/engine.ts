import * as Tone from 'tone'
import { MasterChain, TrackChain } from './chains'
import { useStore } from '../state/store'
import type { Project } from '../types'

const GM_DRUM_MAP: Record<number, number> = {
  36: 0, 35: 0, 38: 1, 40: 1, 42: 2, 44: 2, 46: 3, 39: 4, 45: 5, 47: 5, 37: 6, 49: 7, 51: 7,
}

class Engine {
  private chains = new Map<string, TrackChain>()
  master: MasterChain | null = null
  private metro: Tone.Synth | null = null
  private started = false
  private stepCounter = 0
  private stepInPattern = 0
  private chainPos = 0
  private countInRemaining = 0
  private countInTotal = 0

  get isStarted() {
    return this.started
  }

  async init(): Promise<void> {
    if (this.started) return
    this.started = true
    // Replace the context Tone created at page load with one created inside the
    // user gesture: a load-time context that is resumed later can end up with a
    // silently broken output stream on some Chrome/macOS setups.
    Tone.setContext(new AudioContext({ latencyHint: 'interactive' }))
    await Tone.start()
    Tone.getContext().lookAhead = 0.1

    const st = useStore.getState()
    this.master = new MasterChain(Tone.getDestination())
    this.master.apply(st.project.master)
    for (const t of st.project.tracks) {
      this.chains.set(t.id, new TrackChain(t, this.master.input))
    }

    this.metro = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.04 },
      volume: -10,
    })
    this.metro.connect(Tone.getDestination())

    Tone.getTransport().bpm.value = st.project.bpm
    Tone.getTransport().scheduleRepeat((time) => this.onStep(time), '16n')

    useStore.subscribe((s, prev) => {
      if (s.project !== prev.project) this.sync(s.project, prev.project)
    })
    void this.initMidi()
  }

  private sync(project: Project, prev: Project) {
    Tone.getTransport().bpm.value = project.bpm

    const ids = new Set(project.tracks.map((t) => t.id))
    const prevIds = new Set(prev.tracks.map((t) => t.id))
    const sameTracks = ids.size === prevIds.size && [...ids].every((id) => prevIds.has(id))
    if (!sameTracks) {
      for (const c of this.chains.values()) c.dispose()
      this.chains.clear()
      if (this.master) {
        for (const t of project.tracks) this.chains.set(t.id, new TrackChain(t, this.master.input))
      }
    } else if (project.tracks !== prev.tracks) {
      for (const t of project.tracks) {
        const before = prev.tracks.find((x) => x.id === t.id)
        if (before !== t) this.chains.get(t.id)?.applyParams(t)
      }
    }
    if (project.master !== prev.master) this.master?.apply(project.master)
  }

  private onStep(time: number) {
    const st = useStore.getState()
    const proj = st.project
    const stepDur = Tone.Time('16n').toSeconds()

    const inCountIn = this.countInRemaining > 0
    if (proj.metronome || inCountIn) {
      const q = inCountIn ? this.countInTotal - this.countInRemaining : this.stepInPattern
      if (q % 4 === 0) {
        const downbeat = q % 16 === 0
        this.metro?.triggerAttackRelease(downbeat ? 1760 : 1175, 0.03, time, downbeat ? 0.9 : 0.5)
      }
    }
    if (inCountIn) {
      this.countInRemaining--
      return
    }

    let patIdx = st.currentPattern
    if (proj.chainOn && proj.chain.length > 0) {
      patIdx = proj.chain[this.chainPos % proj.chain.length]
    }
    const pattern = proj.patterns[patIdx]
    if (!pattern) return
    const patternLen = Math.max(
      16,
      ...proj.tracks.map((t) => pattern.tracks[t.id]?.length ?? 16),
    )

    for (const track of proj.tracks) {
      const tp = pattern.tracks[track.id]
      const chain = this.chains.get(track.id)
      if (!tp || !chain) continue
      const local = this.stepInPattern % tp.length
      let t = time
      if (local % 2 === 1) t += proj.swing * stepDur * 0.5
      if (proj.humanize > 0) t += Math.random() * proj.humanize * 0.02

      if (track.kind === 'drum') {
        for (let lane = 0; lane < tp.drums.length; lane++) {
          const s = tp.drums[lane][local]
          if (!s?.on) continue
          if (s.probability < 1 && Math.random() >= s.probability) continue
          chain.triggerDrum(lane, t, s.velocity)
        }
      } else {
        for (const n of tp.notes) {
          if (n.start !== local) continue
          if (n.probability < 1 && Math.random() >= n.probability) continue
          chain.triggerNote(n.pitch, Math.max(n.length * stepDur * 0.95, 0.03), t, n.velocity)
        }
      }
    }

    const uiStep = this.stepInPattern
    Tone.getDraw().schedule(() => {
      const s = useStore.getState()
      s.setPlayStep(uiStep)
      if (s.currentPattern !== patIdx) s.selectPattern(patIdx)
    }, time)

    this.stepCounter++
    this.stepInPattern++
    if (this.stepInPattern >= patternLen) {
      this.stepInPattern = 0
      if (proj.chainOn && proj.chain.length > 0) {
        this.chainPos++
      } else if (!proj.loop) {
        Tone.getTransport().stop(time + stepDur)
        Tone.getDraw().schedule(() => {
          const s = useStore.getState()
          s.setIsPlaying(false)
          s.setPlayStep(-1)
        }, time + stepDur)
      }
    }
  }

  async play(): Promise<void> {
    await this.init()
    const st = useStore.getState()
    if (st.isPlaying) return
    this.stepCounter = 0
    this.stepInPattern = 0
    this.chainPos = 0
    this.countInTotal = st.isRecording && st.project.countIn ? 16 : 0
    this.countInRemaining = this.countInTotal
    const transport = Tone.getTransport()
    transport.stop()
    transport.position = 0
    transport.bpm.value = st.project.bpm
    transport.start('+0.05')
    st.setIsPlaying(true)
  }

  stop(): void {
    Tone.getTransport().stop()
    for (const c of this.chains.values()) c.releaseAll()
    const st = useStore.getState()
    st.setIsPlaying(false)
    st.setPlayStep(-1)
  }

  async togglePlay(): Promise<void> {
    if (useStore.getState().isPlaying) this.stop()
    else await this.play()
  }

  private recordStep(trackLength: number): number | null {
    const transport = Tone.getTransport()
    if (transport.state !== 'started') return null
    const sixteenths = transport.ticks / (transport.PPQ / 4)
    const step = Math.round(sixteenths) - this.countInTotal
    if (step < 0) return null
    return step % trackLength
  }

  async noteOn(pitch: number, velocity = 0.85): Promise<void> {
    await this.init()
    const st = useStore.getState()
    const track = st.project.tracks.find((t) => t.id === st.selectedTrackId)
    const chain = track && this.chains.get(track.id)
    if (!track || !chain) return

    if (track.kind === 'drum') {
      const lane = GM_DRUM_MAP[pitch] ?? ((pitch % 8) + 8) % 8
      chain.triggerDrum(lane, Tone.now(), velocity)
      if (st.isRecording && st.isPlaying) {
        const tp = st.project.patterns[st.currentPattern].tracks[track.id]
        const step = this.recordStep(tp.length)
        if (step !== null) st.updateDrumStep(track.id, lane, step, { on: true, velocity })
      }
      return
    }

    chain.noteOn(pitch, velocity)
    if (st.isRecording && st.isPlaying) {
      const tp = st.project.patterns[st.currentPattern].tracks[track.id]
      const step = this.recordStep(tp.length)
      if (step !== null) st.recordNote(track.id, pitch, step, velocity)
    }
  }

  noteOff(pitch: number): void {
    const st = useStore.getState()
    this.chains.get(st.selectedTrackId)?.noteOff(pitch)
  }

  async previewNote(trackId: string, pitch: number, velocity = 0.85): Promise<void> {
    await this.init()
    const st = useStore.getState()
    const track = st.project.tracks.find((t) => t.id === trackId)
    const chain = this.chains.get(trackId)
    if (!track || !chain) return
    if (track.kind === 'drum') return
    chain.triggerNote(pitch, 0.25, Tone.now(), velocity)
  }

  async previewDrum(trackId: string, lane: number, velocity = 0.85): Promise<void> {
    await this.init()
    this.chains.get(trackId)?.triggerDrum(lane, Tone.now(), velocity)
  }

  getTrackMeter(trackId: string): number {
    const m = this.chains.get(trackId)?.meter.getValue()
    return typeof m === 'number' ? m : 0
  }

  private async initMidi(): Promise<void> {
    try {
      const nav = navigator as unknown as {
        requestMIDIAccess?: () => Promise<{
          inputs: Map<string, { onmidimessage: ((e: { data: Uint8Array }) => void) | null }>
          onstatechange: (() => void) | null
        }>
      }
      if (!nav.requestMIDIAccess) return
      const access = await nav.requestMIDIAccess()
      const attach = () => {
        access.inputs.forEach((input) => {
          input.onmidimessage = (e) => {
            if (!e.data || e.data.length < 3) return
            const [status, d1, d2] = e.data
            const type = status & 0xf0
            if (type === 0x90 && d2 > 0) void this.noteOn(d1, d2 / 127)
            else if (type === 0x80 || (type === 0x90 && d2 === 0)) this.noteOff(d1)
          }
        })
      }
      access.onstatechange = attach
      attach()
    } catch {
      // Web MIDI unavailable or permission denied — keyboard input still works.
    }
  }
}

export const engine = new Engine()
