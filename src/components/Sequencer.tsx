import { memo, useRef } from 'react'
import { useStore } from '../state/store'
import type { Track, TrackPattern } from '../types'
import { clamp } from '../lib/util'
import { PRESET_NAMES, SYNTH_PRESETS } from '../lib/presets'

const COLORS = ['#ff9f1c', '#00ff9f', '#00e5ff', '#b967ff', '#ff4d88', '#ffd60a', '#7bff4d', '#ff6b4d']

function RowPlayhead({ length }: { length: number }) {
  const playStep = useStore((s) => s.playStep)
  if (playStep < 0) return null
  const local = playStep % length
  return (
    <div
      className="pointer-events-none absolute top-0 bottom-0 rounded-sm bg-white/10 ring-1 ring-white/25"
      style={{ left: `${(local / length) * 100}%`, width: `${100 / length}%` }}
    />
  )
}

interface CellsProps {
  track: Track
  tp: TrackPattern
}

const StepCells = memo(function StepCells({ track, tp }: CellsProps) {
  const editMode = useStore((s) => s.editMode)
  const selectedDrumLane = useStore((s) => s.selectedDrumLane)
  const st = useStore.getState()
  const drag = useRef({ startY: 0, startVal: 0, step: -1 })

  const isDrum = track.kind === 'drum'

  const stepState = (step: number) => {
    if (isDrum) {
      const s = tp.drums[selectedDrumLane][step]
      const anyOther = tp.drums.some((row, i) => i !== selectedDrumLane && row[step]?.on)
      return { on: s.on, velocity: s.velocity, probability: s.probability, ghost: anyOther }
    }
    const note = tp.notes.find((n) => n.start === step)
    return { on: !!note, velocity: note?.velocity ?? 0.8, probability: note?.probability ?? 1, ghost: false }
  }

  const adjust = (step: number, dy: number) => {
    const next = clamp(drag.current.startVal + dy / 120, 0, 1)
    if (isDrum) {
      st.updateDrumStep(track.id, selectedDrumLane, step, editMode === 'vel' ? { velocity: next } : { probability: next })
    } else {
      const note = tp.notes.find((n) => n.start === step)
      if (note) st.updateNote(track.id, note.id, editMode === 'vel' ? { velocity: next } : { probability: next })
    }
  }

  return (
    <div
      className="relative grid h-full flex-1 gap-[3px] p-[3px]"
      style={{ gridTemplateColumns: `repeat(${tp.length}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: tp.length }, (_, step) => {
        const s = stepState(step)
        const beat = step % 4 === 0
        let bg: string | undefined
        let extra: React.ReactNode = null
        if (s.on) {
          if (editMode === 'prob') {
            bg = `${track.color}30`
            extra = (
              <div
                className="absolute bottom-0 left-0 right-0 rounded-sm"
                style={{ height: `${s.probability * 100}%`, background: `${track.color}cc` }}
              />
            )
          } else {
            bg = track.color + Math.round(clamp(0.25 + s.velocity * 0.75, 0, 1) * 255).toString(16).padStart(2, '0')
          }
        }
        return (
          <div
            key={step}
            className={`relative cursor-pointer overflow-hidden rounded-sm border transition-colors ${
              s.on ? 'border-transparent' : beat ? 'border-[#33333c] bg-[#191920]' : 'border-[#26262c] bg-[#141419]'
            }`}
            style={s.on ? { background: bg, boxShadow: `0 0 6px ${track.color}44` } : undefined}
            onPointerDown={(e) => {
              e.preventDefault()
              if (editMode === 'note') {
                if (isDrum) st.toggleDrum(track.id, selectedDrumLane, step)
                else st.toggleStep(track.id, step)
                return
              }
              if (!s.on) return
              ;(e.target as Element).setPointerCapture(e.pointerId)
              st.beginGesture()
              drag.current = { startY: e.clientY, startVal: editMode === 'vel' ? s.velocity : s.probability, step }
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1 || editMode === 'note' || drag.current.step !== step) return
              adjust(step, drag.current.startY - e.clientY)
            }}
          >
            {extra}
            {s.ghost && !s.on && (
              <div className="absolute bottom-0.5 left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-white/25" />
            )}
          </div>
        )
      })}
      <RowPlayhead length={tp.length} />
    </div>
  )
})

function TrackHeader({ track }: { track: Track }) {
  const selected = useStore((s) => s.selectedTrackId === track.id)
  const st = useStore.getState()

  const instrument = track.kind === 'drum' ? 'Drum Kit' : 'Synth'

  return (
    <div
      className={`flex w-52 shrink-0 items-center gap-1.5 rounded-l-md border-y border-l px-1.5 ${
        selected ? 'border-[#3a3a48] bg-[#1c1c24]' : 'border-transparent bg-[#15151b]'
      }`}
      onClick={() => st.selectTrack(track.id)}
    >
      <button
        className="h-6 w-1.5 shrink-0 cursor-pointer rounded-full"
        style={{ background: track.color, boxShadow: `0 0 6px ${track.color}88` }}
        title="Cycle track color"
        onClick={(e) => {
          e.stopPropagation()
          const idx = COLORS.indexOf(track.color)
          st.setTrack(track.id, { color: COLORS[(idx + 1) % COLORS.length] }, false)
        }}
      />
      <input
        type="text"
        value={track.name}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => st.setTrack(track.id, { name: e.target.value }, false)}
        className="w-14 min-w-0 bg-transparent text-[11px] font-semibold text-txt"
        spellCheck={false}
      />
      <select
        value={instrument}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'Drum Kit') {
            st.setTrack(track.id, { kind: 'drum' })
          } else if (v !== 'Synth') {
            st.setTrack(track.id, { kind: 'synth', synth: structuredClone(SYNTH_PRESETS[v]) })
          } else {
            st.setTrack(track.id, { kind: 'synth' })
          }
        }}
        className="w-16 rounded border border-transparent bg-transparent text-[9px] text-dim hover:border-[#33333f]"
        title="Instrument"
      >
        <option>Drum Kit</option>
        <option>Synth</option>
        {PRESET_NAMES.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
      <div className="ml-auto flex gap-1">
        <button
          onClick={(e) => {
            e.stopPropagation()
            st.setTrack(track.id, { muted: !track.muted }, false)
          }}
          className={`h-5 w-5 rounded text-[9px] font-bold ${
            track.muted ? 'bg-[#ff4d4d] text-black' : 'border border-[#33333f] text-dim hover:text-txt'
          }`}
          title="Mute"
        >
          M
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            st.setTrack(track.id, { solo: !track.solo }, false)
          }}
          className={`h-5 w-5 rounded text-[9px] font-bold ${
            track.solo ? 'bg-orange text-black' : 'border border-[#33333f] text-dim hover:text-txt'
          }`}
          title="Solo"
        >
          S
        </button>
      </div>
    </div>
  )
}

function TrackRow({ track }: { track: Track }) {
  const tp = useStore((s) => s.project.patterns[s.currentPattern].tracks[track.id])
  if (!tp) return null
  return (
    <div className="flex h-11 min-w-[720px]">
      <TrackHeader track={track} />
      <div className="flex-1 rounded-r-md border-y border-r border-transparent bg-[#101015]">
        <StepCells track={track} tp={tp} />
      </div>
    </div>
  )
}

export default function Sequencer() {
  const tracks = useStore((s) => s.project.tracks)
  return (
    <div className="flex flex-col gap-1 overflow-x-auto p-2">
      {tracks.map((t) => (
        <TrackRow key={t.id} track={t} />
      ))}
    </div>
  )
}
