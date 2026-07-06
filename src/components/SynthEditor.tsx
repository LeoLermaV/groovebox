import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import type { Adsr, OscParams, SynthParams, Track } from '../types'
import { Knob, SelectBox, Toggle } from './controls'
import { SYNTH_PRESETS } from '../lib/presets'
import { engine } from '../audio/engine'

const USER_PRESET_KEY = 'groovebox-user-presets'

function loadUserPresets(): Record<string, SynthParams> {
  try {
    return JSON.parse(localStorage.getItem(USER_PRESET_KEY) ?? '{}') as Record<string, SynthParams>
  } catch {
    return {}
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="glass flex flex-col gap-1 rounded-lg px-2 py-1.5">
      <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-dim">{title}</div>
      <div className="flex items-end gap-1">{children}</div>
    </div>
  )
}

const OSC_TYPES = ['sine', 'sawtooth', 'square', 'triangle', 'noise'] as const

export default function SynthEditor({ track }: { track: Track }) {
  const st = useStore.getState()
  const p = track.synth
  const [presetTick, setPresetTick] = useState(0)
  const userPresets = useMemo(loadUserPresets, [presetTick])

  const update = (fn: (s: SynthParams) => void, gesture = false) => {
    if (!gesture) st.beginGesture()
    const next = structuredClone(track.synth)
    fn(next)
    st.setSynth(track.id, next)
  }
  const gestureUpdate = (fn: (s: SynthParams) => void) => {
    const next = structuredClone(track.synth)
    fn(next)
    st.setSynth(track.id, next)
  }
  const begin = () => st.beginGesture()

  const oscSection = (osc: OscParams, key: 'osc1' | 'osc2', title: string) => (
    <Section title={title}>
      <Toggle on={osc.on} onClick={() => update((s) => (s[key].on = !s[key].on))} label="On" color={track.color} />
      <SelectBox
        value={osc.type}
        options={OSC_TYPES}
        onChange={(v) => update((s) => (s[key].type = v))}
      />
      <Knob label="Level" value={osc.level} min={0} max={1} color={track.color} size={34}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].level = v))} />
      <Knob label="Detune" value={osc.detune} min={-100} max={100} color={track.color} size={34}
        format={(v) => `${v.toFixed(0)}ct`}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].detune = v))} />
      <Knob label="Oct" value={osc.octave} min={-2} max={2} color={track.color} size={34}
        format={(v) => `${Math.round(v)}`}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].octave = Math.round(v)))} />
    </Section>
  )

  const adsrSection = (env: Adsr, key: 'ampEnv' | 'filterEnv', title: string, color: string) => (
    <Section title={title}>
      <Knob label="A" value={env.attack} min={0.001} max={2} log color={color} size={34}
        format={(v) => `${(v * 1000).toFixed(0)}ms`}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].attack = v))} />
      <Knob label="D" value={env.decay} min={0.01} max={2} log color={color} size={34}
        format={(v) => `${(v * 1000).toFixed(0)}ms`}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].decay = v))} />
      <Knob label="S" value={env.sustain} min={0} max={1} color={color} size={34}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].sustain = v))} />
      <Knob label="R" value={env.release} min={0.01} max={4} log color={color} size={34}
        format={(v) => `${(v * 1000).toFixed(0)}ms`}
        onStart={begin} onChange={(v) => gestureUpdate((s) => (s[key].release = v))} />
    </Section>
  )

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-2">
      <div className="flex items-center gap-2">
        <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-dim">Preset</span>
        <select
          className="rounded-md border border-[#33333f] bg-[#1a1a21] px-1.5 py-1 text-[11px] text-txt"
          value=""
          onChange={(e) => {
            const name = e.target.value
            const preset = SYNTH_PRESETS[name] ?? userPresets[name]
            if (preset) {
              st.beginGesture()
              st.setSynth(track.id, structuredClone(preset))
            }
          }}
        >
          <option value="" disabled>
            Load preset…
          </option>
          <optgroup label="Factory">
            {Object.keys(SYNTH_PRESETS).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </optgroup>
          {Object.keys(userPresets).length > 0 && (
            <optgroup label="User">
              {Object.keys(userPresets).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </optgroup>
          )}
        </select>
        <button
          onClick={() => {
            const name = prompt('Preset name?')
            if (!name) return
            const all = loadUserPresets()
            all[name] = structuredClone(track.synth)
            try {
              localStorage.setItem(USER_PRESET_KEY, JSON.stringify(all))
              setPresetTick((t) => t + 1)
            } catch {
              alert('Could not save preset (storage unavailable).')
            }
          }}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-txt"
        >
          Save preset
        </button>
        <button
          onClick={() => st.genPatch(track.id)}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-orange hover:border-orange/50"
          title="Random synth patch"
        >
          ⚄ Random patch
        </button>
        <button
          onClick={() => void engine.previewNote(track.id, 60)}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-txt"
        >
          Audition C4
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {oscSection(p.osc1, 'osc1', 'Osc 1')}
        {oscSection(p.osc2, 'osc2', 'Osc 2')}
        <Section title="Voice">
          <Knob label="Unison" value={p.unison} min={1} max={7} color={track.color} size={34}
            format={(v) => `${Math.round(v)}`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.unison = Math.round(v)))} />
          <Knob label="Spread" value={p.spread} min={0} max={100} color={track.color} size={34}
            format={(v) => v.toFixed(0)}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.spread = v))} />
          <Knob label="Glide" value={p.glide} min={0} max={0.3} color={track.color} size={34}
            format={(v) => (v === 0 ? 'off' : `${(v * 1000).toFixed(0)}ms`)}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.glide = v < 0.005 ? 0 : v))} />
        </Section>
        {adsrSection(p.ampEnv, 'ampEnv', 'Amp Env', '#00ff9f')}
        <Section title="Filter">
          <SelectBox
            value={p.filter.type}
            options={['lowpass', 'highpass', 'bandpass'] as const}
            labels={{ lowpass: 'LP', highpass: 'HP', bandpass: 'BP' }}
            onChange={(v) => update((s) => (s.filter.type = v))}
          />
          <Knob label="Cutoff" value={p.filter.cutoff} min={40} max={16000} log color="#00e5ff" size={34}
            format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0))}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.filter.cutoff = v))} />
          <Knob label="Res" value={p.filter.q} min={0.1} max={12} color="#00e5ff" size={34}
            format={(v) => v.toFixed(1)}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.filter.q = v))} />
          <Knob label="Env Amt" value={p.filter.envAmount} min={0} max={4} color="#00e5ff" size={34}
            format={(v) => `${v.toFixed(1)}oct`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.filter.envAmount = v))} />
        </Section>
        {adsrSection(p.filterEnv, 'filterEnv', 'Filter Env', '#00e5ff')}
        <Section title="LFO">
          <Toggle on={p.lfo.on} onClick={() => update((s) => (s.lfo.on = !s.lfo.on))} label="On" color="#b967ff" />
          <SelectBox value={p.lfo.shape} options={['sine', 'triangle', 'square', 'sawtooth'] as const}
            onChange={(v) => update((s) => (s.lfo.shape = v))} />
          <SelectBox value={p.lfo.target} options={['filter', 'amp', 'pan'] as const}
            onChange={(v) => update((s) => (s.lfo.target = v))} />
          <Knob label="Rate" value={p.lfo.rate} min={0.05} max={20} log color="#b967ff" size={34}
            format={(v) => `${v.toFixed(1)}Hz`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.lfo.rate = v))} />
          <Knob label="Amt" value={p.lfo.amount} min={0} max={1} color="#b967ff" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.lfo.amount = v))} />
        </Section>
      </div>

      <div className="flex flex-wrap gap-2">
        <Section title="Distortion">
          <Toggle on={p.fx.distortion.on} onClick={() => update((s) => (s.fx.distortion.on = !s.fx.distortion.on))} label="On" color="#ff6b4d" />
          <Knob label="Drive" value={p.fx.distortion.amount} min={0} max={1} color="#ff6b4d" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.distortion.amount = v))} />
        </Section>
        <Section title="Bitcrush">
          <Toggle on={p.fx.bitcrush.on} onClick={() => update((s) => (s.fx.bitcrush.on = !s.fx.bitcrush.on))} label="On" color="#ff6b4d" />
          <Knob label="Bits" value={p.fx.bitcrush.bits} min={1} max={16} color="#ff6b4d" size={34}
            format={(v) => `${Math.round(v)}`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.bitcrush.bits = Math.round(v)))} />
        </Section>
        <Section title="Chorus">
          <Toggle on={p.fx.chorus.on} onClick={() => update((s) => (s.fx.chorus.on = !s.fx.chorus.on))} label="On" color="#b967ff" />
          <Knob label="Rate" value={p.fx.chorus.rate} min={0.1} max={8} log color="#b967ff" size={34}
            format={(v) => `${v.toFixed(1)}Hz`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.chorus.rate = v))} />
          <Knob label="Depth" value={p.fx.chorus.depth} min={0} max={1} color="#b967ff" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.chorus.depth = v))} />
          <Knob label="Mix" value={p.fx.chorus.mix} min={0} max={1} color="#b967ff" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.chorus.mix = v))} />
        </Section>
        <Section title="Delay">
          <Toggle on={p.fx.delay.on} onClick={() => update((s) => (s.fx.delay.on = !s.fx.delay.on))} label="On" color="#00e5ff" />
          <Knob label="Time" value={p.fx.delay.time} min={0.02} max={1} color="#00e5ff" size={34}
            format={(v) => `${(v * 1000).toFixed(0)}ms`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.delay.time = v))} />
          <Knob label="FB" value={p.fx.delay.feedback} min={0} max={0.9} color="#00e5ff" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.delay.feedback = v))} />
          <Knob label="Mix" value={p.fx.delay.mix} min={0} max={1} color="#00e5ff" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.delay.mix = v))} />
        </Section>
        <Section title="Reverb">
          <Toggle on={p.fx.reverb.on} onClick={() => update((s) => (s.fx.reverb.on = !s.fx.reverb.on))} label="On" color="#00ff9f" />
          <Knob label="Decay" value={p.fx.reverb.decay} min={0.3} max={8} log color="#00ff9f" size={34}
            format={(v) => `${v.toFixed(1)}s`}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.reverb.decay = v))} />
          <Knob label="Mix" value={p.fx.reverb.mix} min={0} max={1} color="#00ff9f" size={34}
            onStart={begin} onChange={(v) => gestureUpdate((s) => (s.fx.reverb.mix = v))} />
        </Section>
      </div>
    </div>
  )
}
