import * as Tone from 'tone'
import type { MasterFx, OscParams, SynthParams, Track } from '../types'
import { midiToName } from '../lib/util'

type AnyInstrument = Tone.PolySynth | Tone.Synth | Tone.NoiseSynth

interface Layer {
  instrument: AnyInstrument
  gain: Tone.Gain
  isNoise: boolean
  isMono: boolean
}

function oscillatorConfig(osc: OscParams, unison: number, spread: number) {
  if (unison > 1) {
    return { type: `fat${osc.type}` as never, count: unison, spread }
  }
  return { type: osc.type as never }
}

function buildLayer(osc: OscParams, p: SynthParams, dest: Tone.InputNode): Layer {
  const gain = new Tone.Gain(osc.level)
  gain.connect(dest)
  if (osc.type === 'noise') {
    const instrument = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { ...p.ampEnv },
    })
    instrument.connect(gain)
    return { instrument, gain, isNoise: true, isMono: true }
  }
  if (p.glide > 0) {
    const instrument = new Tone.Synth({
      portamento: p.glide,
      oscillator: oscillatorConfig(osc, p.unison, p.spread),
      envelope: { ...p.ampEnv },
      detune: osc.detune + osc.octave * 1200,
    })
    instrument.connect(gain)
    return { instrument, gain, isNoise: false, isMono: true }
  }
  const instrument = new Tone.PolySynth(Tone.Synth, {
    oscillator: oscillatorConfig(osc, p.unison, p.spread),
    envelope: { ...p.ampEnv },
    detune: osc.detune + osc.octave * 1200,
  })
  instrument.maxPolyphony = 16
  instrument.connect(gain)
  return { instrument, gain, isNoise: false, isMono: true }
}

interface DrumKit {
  voices: Array<{ trigger: (time: number, velocity: number) => void }>
  nodes: Array<{ dispose: () => void }>
}

function buildDrumKit(dest: Tone.InputNode): DrumKit {
  const nodes: Array<{ dispose: () => void }> = []
  const own = <T extends { dispose: () => void }>(n: T): T => {
    nodes.push(n)
    return n
  }

  const kick = own(new Tone.MembraneSynth({
    pitchDecay: 0.045, octaves: 7,
    envelope: { attack: 0.001, decay: 0.42, sustain: 0.01, release: 0.4 },
  }))
  kick.connect(dest as Tone.ToneAudioNode)

  const makeNoise = (decay: number, filterType: BiquadFilterType, freq: number, q = 1) => {
    const f = own(new Tone.Filter({ type: filterType, frequency: freq, Q: q }))
    f.connect(dest as Tone.ToneAudioNode)
    const n = own(new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay, sustain: 0 },
    }))
    n.connect(f)
    return n
  }

  const snareNoise = makeNoise(0.19, 'highpass', 1400)
  const snareBody = own(new Tone.MembraneSynth({
    pitchDecay: 0.02, octaves: 2,
    envelope: { attack: 0.001, decay: 0.12, sustain: 0 },
  }))
  const snareBodyGain = own(new Tone.Gain(0.5))
  snareBodyGain.connect(dest as Tone.ToneAudioNode)
  snareBody.connect(snareBodyGain)

  const ch = makeNoise(0.045, 'highpass', 8200, 1.2)
  const oh = makeNoise(0.35, 'highpass', 7200, 1.1)
  const clap = makeNoise(0.16, 'bandpass', 1150, 1.6)
  const tom = own(new Tone.MembraneSynth({
    pitchDecay: 0.09, octaves: 3.5,
    envelope: { attack: 0.001, decay: 0.3, sustain: 0.01, release: 0.3 },
  }))
  tom.connect(dest as Tone.ToneAudioNode)

  const percGain = own(new Tone.Gain(0.4))
  percGain.connect(dest as Tone.ToneAudioNode)
  const perc = own(new Tone.MetalSynth({
    envelope: { attack: 0.001, decay: 0.12, release: 0.05 },
    harmonicity: 4.1, modulationIndex: 22, resonance: 3600, octaves: 1,
  }))
  perc.connect(percGain)

  const fxGain = own(new Tone.Gain(0.35))
  fxGain.connect(dest as Tone.ToneAudioNode)
  const fxVoice = own(new Tone.MetalSynth({
    envelope: { attack: 0.002, decay: 0.7, release: 0.2 },
    harmonicity: 8.5, modulationIndex: 40, resonance: 1800, octaves: 1.6,
  }))
  fxVoice.connect(fxGain)

  const voices = [
    { trigger: (t: number, v: number) => kick.triggerAttackRelease('C1', '8n', t, v) },
    {
      trigger: (t: number, v: number) => {
        snareNoise.triggerAttackRelease('16n', t, v)
        snareBody.triggerAttackRelease('G2', '16n', t, v * 0.7)
      },
    },
    { trigger: (t: number, v: number) => ch.triggerAttackRelease('32n', t, v) },
    { trigger: (t: number, v: number) => oh.triggerAttackRelease('8n', t, v) },
    { trigger: (t: number, v: number) => clap.triggerAttackRelease('16n', t, v) },
    { trigger: (t: number, v: number) => tom.triggerAttackRelease('A2', '8n', t, v) },
    { trigger: (t: number, v: number) => perc.triggerAttackRelease('C5', '16n', t, v) },
    { trigger: (t: number, v: number) => fxVoice.triggerAttackRelease('C4', '4n', t, v) },
  ]

  return { voices, nodes }
}

function structuralKey(track: Track): string {
  const p = track.synth
  return JSON.stringify([
    track.kind,
    p.osc1.on, p.osc1.type,
    p.osc2.on, p.osc2.type,
    p.unison, p.spread, p.glide > 0,
  ])
}

export class TrackChain {
  readonly trackId: string
  private key: string
  private layers: Layer[] = []
  private drumKit: DrumKit | null = null
  private readonly synthBus: Tone.Gain
  private readonly filter: Tone.Filter
  private readonly freqEnv: Tone.FrequencyEnvelope
  private readonly lfo: Tone.LFO
  private readonly tremGain: Tone.Gain
  private readonly dist: Tone.Distortion
  private readonly crush: Tone.BitCrusher
  private readonly chorus: Tone.Chorus
  private readonly delay: Tone.FeedbackDelay
  private readonly reverb: Tone.Reverb
  readonly channel: Tone.Channel
  readonly meter: Tone.Meter
  readonly ready: Promise<void>
  private lfoTarget: 'filter' | 'amp' | 'pan' | null = null
  private heldPitches = new Set<number>()

  constructor(track: Track, destination: Tone.InputNode) {
    this.trackId = track.id
    this.key = structuralKey(track)

    this.synthBus = new Tone.Gain(1)
    this.filter = new Tone.Filter({ type: track.synth.filter.type, frequency: 0, Q: track.synth.filter.q })
    this.freqEnv = new Tone.FrequencyEnvelope({
      ...track.synth.filterEnv,
      baseFrequency: track.synth.filter.cutoff,
      octaves: track.synth.filter.envAmount,
    })
    this.freqEnv.connect(this.filter.frequency)
    this.lfo = new Tone.LFO({ frequency: track.synth.lfo.rate, min: -1, max: 1, type: track.synth.lfo.shape })
    this.lfo.start()
    this.tremGain = new Tone.Gain(1)

    this.dist = new Tone.Distortion({ distortion: 0.3, wet: 0 })
    this.crush = new Tone.BitCrusher(8)
    this.crush.wet.value = 0
    this.chorus = new Tone.Chorus({ frequency: 1.5, depth: 0.5, wet: 0 })
    this.chorus.start()
    this.delay = new Tone.FeedbackDelay({ delayTime: 0.25, feedback: 0.35, wet: 0 })
    this.reverb = new Tone.Reverb({ decay: 2.2, wet: 0 })
    this.ready = this.reverb.ready

    this.channel = new Tone.Channel({ volume: track.volume, pan: track.pan, mute: track.muted, solo: track.solo })
    this.meter = new Tone.Meter({ normalRange: true, smoothing: 0.85 })

    this.synthBus.chain(
      this.filter, this.tremGain, this.dist, this.crush, this.chorus, this.delay, this.reverb, this.channel,
    )
    this.channel.connect(this.meter)
    this.channel.connect(destination as Tone.ToneAudioNode)

    this.rebuildSources(track)
    this.applyParams(track)
  }

  private rebuildSources(track: Track) {
    for (const l of this.layers) {
      l.instrument.dispose()
      l.gain.dispose()
    }
    this.layers = []
    if (this.drumKit) {
      for (const n of this.drumKit.nodes) n.dispose()
      this.drumKit = null
    }
    if (track.kind === 'drum') {
      this.drumKit = buildDrumKit(this.synthBus)
    } else {
      const p = track.synth
      if (p.osc1.on) this.layers.push(buildLayer(p.osc1, p, this.synthBus))
      if (p.osc2.on) this.layers.push(buildLayer(p.osc2, p, this.synthBus))
    }
  }

  applyParams(track: Track) {
    const p = track.synth
    const key = structuralKey(track)
    if (key !== this.key) {
      this.key = key
      this.rebuildSources(track)
    }

    const oscs = [p.osc1, p.osc2].filter((o) => o.on)
    this.layers.forEach((layer, i) => {
      const osc = oscs[i]
      if (!osc) return
      layer.gain.gain.value = osc.level
      if (layer.isNoise) {
        ;(layer.instrument as Tone.NoiseSynth).set({ envelope: { ...p.ampEnv } })
      } else {
        ;(layer.instrument as Tone.PolySynth | Tone.Synth).set({
          envelope: { ...p.ampEnv },
          detune: osc.detune + osc.octave * 1200,
          portamento: p.glide,
        } as never)
      }
    })

    this.filter.type = p.filter.type
    this.filter.Q.value = p.filter.q
    this.freqEnv.set({ ...p.filterEnv })
    this.freqEnv.baseFrequency = p.filter.cutoff
    this.freqEnv.octaves = p.filter.envAmount

    this.applyLfo(p)

    this.dist.distortion = p.fx.distortion.amount
    this.dist.wet.value = p.fx.distortion.on ? 1 : 0
    this.crush.bits.value = p.fx.bitcrush.bits
    this.crush.wet.value = p.fx.bitcrush.on ? 1 : 0
    this.chorus.frequency.value = p.fx.chorus.rate
    this.chorus.depth = p.fx.chorus.depth
    this.chorus.wet.value = p.fx.chorus.on ? p.fx.chorus.mix : 0
    this.delay.delayTime.value = p.fx.delay.time
    this.delay.feedback.value = p.fx.delay.feedback
    this.delay.wet.value = p.fx.delay.on ? p.fx.delay.mix : 0
    if (p.fx.reverb.on && Math.abs(this.reverb.decay as number - p.fx.reverb.decay) > 0.01) {
      this.reverb.decay = p.fx.reverb.decay
    }
    this.reverb.wet.value = p.fx.reverb.on ? p.fx.reverb.mix : 0

    this.channel.volume.value = track.volume
    if (this.lfoTarget !== 'pan') this.channel.pan.value = track.pan
    this.channel.mute = track.muted
    this.channel.solo = track.solo
  }

  private applyLfo(p: SynthParams) {
    const target = p.lfo.on ? p.lfo.target : null
    if (target !== this.lfoTarget) {
      this.lfo.disconnect()
      this.tremGain.gain.value = 1
      this.channel.pan.value = 0
      if (target === 'filter') this.lfo.connect(this.filter.frequency)
      if (target === 'amp') {
        this.tremGain.gain.value = 0
        this.lfo.connect(this.tremGain.gain)
      }
      if (target === 'pan') this.lfo.connect(this.channel.pan)
      this.lfoTarget = target
    }
    this.lfo.frequency.value = p.lfo.rate
    this.lfo.type = p.lfo.shape
    if (target === 'filter') {
      const range = p.lfo.amount * Math.min(p.filter.cutoff, 4000)
      this.lfo.min = -range
      this.lfo.max = range
    } else if (target === 'amp') {
      this.lfo.min = Math.max(0, 1 - p.lfo.amount)
      this.lfo.max = 1
    } else if (target === 'pan') {
      this.lfo.min = -p.lfo.amount
      this.lfo.max = p.lfo.amount
    }
  }

  triggerNote(pitch: number, durationSec: number, time: number, velocity: number) {
    for (const layer of this.layers) {
      if (layer.isNoise) {
        ;(layer.instrument as Tone.NoiseSynth).triggerAttackRelease(durationSec, time, velocity)
      } else {
        ;(layer.instrument as Tone.PolySynth).triggerAttackRelease(midiToName(pitch), durationSec, time, velocity)
      }
    }
    this.freqEnv.triggerAttackRelease(durationSec, time)
  }

  triggerDrum(lane: number, time: number, velocity: number) {
    this.drumKit?.voices[lane]?.trigger(time, velocity)
  }

  noteOn(pitch: number, velocity: number) {
    if (this.heldPitches.has(pitch)) return
    this.heldPitches.add(pitch)
    const now = Tone.now()
    for (const layer of this.layers) {
      if (layer.isNoise) {
        ;(layer.instrument as Tone.NoiseSynth).triggerAttack(now, velocity)
      } else {
        ;(layer.instrument as Tone.PolySynth).triggerAttack(midiToName(pitch), now, velocity)
      }
    }
    this.freqEnv.triggerAttack(now)
  }

  noteOff(pitch: number) {
    if (!this.heldPitches.delete(pitch)) return
    const now = Tone.now()
    for (const layer of this.layers) {
      if (layer.isNoise) {
        ;(layer.instrument as Tone.NoiseSynth).triggerRelease(now)
      } else if (layer.isMono) {
        ;(layer.instrument as Tone.Synth).triggerRelease(now)
      } else {
        ;(layer.instrument as Tone.PolySynth).triggerRelease(midiToName(pitch), now)
      }
    }
    if (this.heldPitches.size === 0) this.freqEnv.triggerRelease(now)
  }

  releaseAll() {
    this.heldPitches.clear()
    for (const layer of this.layers) {
      const inst = layer.instrument as { releaseAll?: () => void; triggerRelease?: (t?: number) => void }
      if (inst.releaseAll) inst.releaseAll()
      else inst.triggerRelease?.()
    }
  }

  dispose() {
    for (const l of this.layers) {
      l.instrument.dispose()
      l.gain.dispose()
    }
    if (this.drumKit) for (const n of this.drumKit.nodes) n.dispose()
    for (const n of [
      this.synthBus, this.filter, this.freqEnv, this.lfo, this.tremGain,
      this.dist, this.crush, this.chorus, this.delay, this.reverb, this.channel, this.meter,
    ]) {
      n.dispose()
    }
  }
}

export class MasterChain {
  readonly input: Tone.Gain
  private readonly eq: Tone.EQ3
  private readonly comp: Tone.Compressor
  private readonly limiter: Tone.Limiter
  private readonly volume: Tone.Volume
  readonly meter: Tone.Meter
  readonly waveform: Tone.Analyser
  readonly fft: Tone.Analyser

  constructor(destination: Tone.InputNode) {
    this.input = new Tone.Gain(1)
    this.eq = new Tone.EQ3()
    this.comp = new Tone.Compressor()
    this.limiter = new Tone.Limiter(-1)
    this.volume = new Tone.Volume(-3)
    this.meter = new Tone.Meter({ normalRange: true, smoothing: 0.8 })
    this.waveform = new Tone.Analyser('waveform', 1024)
    this.fft = new Tone.Analyser('fft', 256)

    this.input.chain(this.eq, this.comp, this.limiter, this.volume)
    this.volume.connect(destination as Tone.ToneAudioNode)
    this.volume.connect(this.meter)
    this.volume.connect(this.waveform)
    this.volume.connect(this.fft)
  }

  apply(m: MasterFx) {
    this.eq.low.value = m.eq.low
    this.eq.mid.value = m.eq.mid
    this.eq.high.value = m.eq.high
    this.comp.threshold.value = m.comp.on ? m.comp.threshold : 0
    this.comp.ratio.value = m.comp.on ? m.comp.ratio : 1
    this.comp.attack.value = m.comp.attack
    this.comp.release.value = m.comp.release
    this.limiter.threshold.value = m.limiter.on ? m.limiter.threshold : 0
    this.volume.volume.value = m.volume
  }

  dispose() {
    for (const n of [this.input, this.eq, this.comp, this.limiter, this.volume, this.meter, this.waveform, this.fft]) {
      n.dispose()
    }
  }
}
