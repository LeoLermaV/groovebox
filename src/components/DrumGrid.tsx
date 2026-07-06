import { useRef } from 'react'
import { useStore } from '../state/store'
import type { Track } from '../types'
import { DRUM_LANES } from '../types'
import { clamp } from '../lib/util'
import { engine } from '../audio/engine'

export default function DrumGrid({ track }: { track: Track }) {
  const tp = useStore((s) => s.project.patterns[s.currentPattern].tracks[track.id])
  const editMode = useStore((s) => s.editMode)
  const selectedDrumLane = useStore((s) => s.selectedDrumLane)
  const playStep = useStore((s) => s.playStep)
  const st = useStore.getState()
  const drag = useRef({ startY: 0, startVal: 0, lane: -1, step: -1 })

  if (!tp) return null
  const local = playStep >= 0 ? playStep % tp.length : -1

  return (
    <div className="flex h-full flex-col gap-[3px] overflow-auto p-2">
      {DRUM_LANES.map((laneName, lane) => (
        <div key={laneName} className="flex min-h-6 flex-1 items-stretch gap-1">
          <button
            onClick={() => {
              st.setSelectedDrumLane(lane)
              void engine.previewDrum(track.id, lane)
            }}
            className={`w-16 shrink-0 rounded-sm border px-1 text-left text-[10px] font-semibold uppercase tracking-wide ${
              lane === selectedDrumLane
                ? 'border-transparent text-black'
                : 'border-[#2a2a34] text-dim hover:text-txt'
            }`}
            style={lane === selectedDrumLane ? { background: track.color } : undefined}
            title="Select lane / preview sound"
          >
            {laneName}
          </button>
          <div
            className="grid flex-1 gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${tp.length}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: tp.length }, (_, step) => {
              const s = tp.drums[lane][step]
              const beat = step % 4 === 0
              const playing = step === local
              let style: React.CSSProperties | undefined
              if (s.on) {
                const alpha = editMode === 'prob' ? 0.2 : clamp(0.25 + s.velocity * 0.75, 0, 1)
                style = {
                  background: track.color + Math.round(alpha * 255).toString(16).padStart(2, '0'),
                  boxShadow: `0 0 5px ${track.color}44`,
                }
              }
              return (
                <div
                  key={step}
                  className={`relative cursor-pointer overflow-hidden rounded-sm border ${
                    s.on ? 'border-transparent' : beat ? 'border-[#33333c] bg-[#191920]' : 'border-[#26262c] bg-[#141419]'
                  } ${playing ? 'ring-1 ring-white/40' : ''}`}
                  style={style}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    if (editMode === 'note') {
                      st.toggleDrum(track.id, lane, step)
                      if (!s.on) void engine.previewDrum(track.id, lane, s.velocity)
                      return
                    }
                    if (!s.on) return
                    ;(e.target as Element).setPointerCapture(e.pointerId)
                    st.beginGesture()
                    drag.current = {
                      startY: e.clientY,
                      startVal: editMode === 'vel' ? s.velocity : s.probability,
                      lane,
                      step,
                    }
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons !== 1 || editMode === 'note') return
                    if (drag.current.lane !== lane || drag.current.step !== step) return
                    const next = clamp(drag.current.startVal + (drag.current.startY - e.clientY) / 120, 0, 1)
                    st.updateDrumStep(
                      track.id,
                      lane,
                      step,
                      editMode === 'vel' ? { velocity: next } : { probability: next },
                    )
                  }}
                >
                  {s.on && editMode === 'prob' && (
                    <div
                      className="absolute bottom-0 left-0 right-0"
                      style={{ height: `${s.probability * 100}%`, background: `${track.color}cc` }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
