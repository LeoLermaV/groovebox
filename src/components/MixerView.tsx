import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { engine } from '../audio/engine'
import { Fader, Knob, Toggle } from './controls'
import { dbToLabel } from '../lib/util'

interface MeterSub {
  el: HTMLDivElement
  getValue: () => number
  color: string
}

// One rAF loop drives every meter; each Meter is a dumb subscriber. Nine
// independent loops (18 under StrictMode double-effects) were the leading
// suspect for the mixer-open audio dropout, and were wasteful regardless.
const meterSubs = new Set<MeterSub>()
let meterRaf = 0

const meterTick = () => {
  for (const sub of meterSubs) {
    const v = Math.min(1, sub.getValue() * 1.4)
    sub.el.style.height = `${v * 100}%`
    sub.el.style.background = v > 0.85 ? '#ff4d4d' : sub.color
  }
  meterRaf = requestAnimationFrame(meterTick)
}

function subscribeMeter(sub: MeterSub): () => void {
  meterSubs.add(sub)
  if (meterSubs.size === 1) meterRaf = requestAnimationFrame(meterTick)
  return () => {
    meterSubs.delete(sub)
    if (meterSubs.size === 0) cancelAnimationFrame(meterRaf)
  }
}

function Meter({ getValue, color }: { getValue: () => number; color: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    return subscribeMeter({ el, getValue, color })
  }, [getValue, color])

  return (
    <div className="relative h-full w-1.5 overflow-hidden rounded bg-[#1a1a21]">
      <div ref={ref} className="absolute bottom-0 left-0 right-0 transition-none" style={{ background: color }} />
    </div>
  )
}

export default function MixerView() {
  const tracks = useStore((s) => s.project.tracks)
  const master = useStore((s) => s.project.master)
  const st = useStore.getState()

  const setMaster = (patch: Partial<typeof master>) => {
    st.updateProject({ master: { ...master, ...patch } }, false)
  }

  return (
    <div className="flex h-full gap-2 overflow-x-auto p-2">
      {tracks.map((t) => (
        <div key={t.id} className="glass flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg p-2">
          <div className="w-full truncate text-center text-[10px] font-semibold" style={{ color: t.color }}>
            {t.name}
          </div>
          <Knob
            label="Pan"
            value={t.pan}
            min={-1}
            max={1}
            size={30}
            color={t.color}
            format={(v) => (Math.abs(v) < 0.02 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`)}
            onStart={st.beginGesture}
            onChange={(v) => st.setTrack(t.id, { pan: v }, false)}
          />
          <div className="flex flex-1 items-stretch gap-1.5 py-1">
            <Fader
              value={t.volume}
              min={-48}
              max={6}
              height={110}
              color={t.color}
              onStart={st.beginGesture}
              onChange={(v) => st.setTrack(t.id, { volume: v }, false)}
            />
            <div className="h-[110px]">
              <Meter getValue={() => engine.getTrackMeter(t.id)} color={t.color} />
            </div>
          </div>
          <div className="font-num text-[9px] text-dim">{dbToLabel(t.volume)}</div>
          <div className="flex gap-1">
            <button
              onClick={() => st.setTrack(t.id, { muted: !t.muted }, false)}
              className={`h-5 w-6 rounded text-[9px] font-bold ${t.muted ? 'bg-[#ff4d4d] text-black' : 'border border-[#33333f] text-dim'}`}
            >
              M
            </button>
            <button
              onClick={() => st.setTrack(t.id, { solo: !t.solo }, false)}
              className={`h-5 w-6 rounded text-[9px] font-bold ${t.solo ? 'bg-orange text-black' : 'border border-[#33333f] text-dim'}`}
            >
              S
            </button>
          </div>
        </div>
      ))}

      <div className="mx-1 w-px shrink-0 bg-[#26262e]" />

      <div className="glass flex shrink-0 flex-col gap-1 rounded-lg p-2">
        <div className="text-center text-[10px] font-bold uppercase tracking-[0.2em] text-green">Master</div>
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center gap-1">
            <div className="text-[9px] uppercase tracking-wider text-dim">EQ</div>
            <Knob label="Low" value={master.eq.low} min={-12} max={12} size={32} color="#00ff9f"
              format={(v) => `${v.toFixed(0)}dB`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ eq: { ...master.eq, low: v } })} />
            <Knob label="Mid" value={master.eq.mid} min={-12} max={12} size={32} color="#00ff9f"
              format={(v) => `${v.toFixed(0)}dB`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ eq: { ...master.eq, mid: v } })} />
            <Knob label="High" value={master.eq.high} min={-12} max={12} size={32} color="#00ff9f"
              format={(v) => `${v.toFixed(0)}dB`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ eq: { ...master.eq, high: v } })} />
          </div>
          <div className="flex flex-col items-center gap-1">
            <Toggle on={master.comp.on} onClick={() => setMaster({ comp: { ...master.comp, on: !master.comp.on } })} label="Comp" color="#00e5ff" />
            <Knob label="Thresh" value={master.comp.threshold} min={-48} max={0} size={32} color="#00e5ff"
              format={(v) => `${v.toFixed(0)}dB`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ comp: { ...master.comp, threshold: v } })} />
            <Knob label="Ratio" value={master.comp.ratio} min={1} max={20} size={32} color="#00e5ff"
              format={(v) => `${v.toFixed(1)}:1`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ comp: { ...master.comp, ratio: v } })} />
            <Knob label="Atk" value={master.comp.attack} min={0.001} max={0.3} log size={32} color="#00e5ff"
              format={(v) => `${(v * 1000).toFixed(0)}ms`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ comp: { ...master.comp, attack: v } })} />
            <Knob label="Rel" value={master.comp.release} min={0.02} max={1} log size={32} color="#00e5ff"
              format={(v) => `${(v * 1000).toFixed(0)}ms`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ comp: { ...master.comp, release: v } })} />
          </div>
          <div className="flex flex-col items-center gap-1">
            <Toggle on={master.limiter.on} onClick={() => setMaster({ limiter: { ...master.limiter, on: !master.limiter.on } })} label="Limit" color="#ff9f1c" />
            <Knob label="Ceil" value={master.limiter.threshold} min={-12} max={0} size={32} color="#ff9f1c"
              format={(v) => `${v.toFixed(1)}dB`}
              onStart={st.beginGesture}
              onChange={(v) => setMaster({ limiter: { ...master.limiter, threshold: v } })} />
          </div>
          <div className="flex flex-col items-center gap-1">
            <div className="text-[9px] uppercase tracking-wider text-dim">Out</div>
            <div className="flex items-stretch gap-1.5">
              <Fader
                value={master.volume}
                min={-48}
                max={6}
                height={130}
                color="#00ff9f"
                onStart={st.beginGesture}
                onChange={(v) => setMaster({ volume: v })}
              />
              <div className="h-[130px]">
                <Meter
                  getValue={() => {
                    const m = engine.master?.meter.getValue()
                    return typeof m === 'number' ? m : 0
                  }}
                  color="#00ff9f"
                />
              </div>
            </div>
            <div className="font-num text-[9px] text-dim">{dbToLabel(master.volume)}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
