import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import type { NoteEvent, Track } from '../types'
import { clamp, isBlackKey, midiToName, uid } from '../lib/util'
import { engine } from '../audio/engine'

const PITCH_MAX = 96
const PITCH_MIN = 24
const ROWS = PITCH_MAX - PITCH_MIN + 1
const ROW_H = 14

interface DragState {
  type: 'move' | 'resize' | 'vel' | 'prob'
  noteId: string
  startX: number
  startY: number
  orig: NoteEvent
}

export default function PianoRoll({ track }: { track: Track }) {
  const tp = useStore((s) => s.project.patterns[s.currentPattern].tracks[track.id])
  const editMode = useStore((s) => s.editMode)
  const playStep = useStore((s) => s.playStep)
  const st = useStore.getState()
  const [zoom, setZoom] = useState(26)
  const [snap, setSnap] = useState(1)
  const drag = useRef<DragState | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const notes = useStore.getState().project.patterns[useStore.getState().currentPattern].tracks[track.id]?.notes
    const center = notes && notes.length > 0
      ? notes.reduce((sum, n) => sum + n.pitch, 0) / notes.length
      : 60
    el.scrollTop = (PITCH_MAX - center) * ROW_H - el.clientHeight / 2
  }, [track.id])

  if (!tp) return null
  const width = tp.length * zoom
  const local = playStep >= 0 ? playStep % tp.length : -1

  const onNotePointerDown = (e: React.PointerEvent, note: NoteEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.button === 2 || e.altKey) {
      st.deleteNote(track.id, note.id)
      return
    }
    ;(e.target as Element).setPointerCapture(e.pointerId)
    st.beginGesture()
    const rect = (e.target as Element).getBoundingClientRect()
    const nearRightEdge = e.clientX > rect.right - 7 && editMode === 'note'
    drag.current = {
      type: editMode === 'note' ? (nearRightEdge ? 'resize' : 'move') : editMode === 'vel' ? 'vel' : 'prob',
      noteId: note.id,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...note },
    }
  }

  const onNotePointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || e.buttons !== 1) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (d.type === 'move') {
      const dSteps = Math.round(dx / zoom / snap) * snap
      const dPitch = -Math.round(dy / ROW_H)
      const start = clamp(d.orig.start + dSteps, 0, tp.length - 1)
      const pitch = clamp(d.orig.pitch + dPitch, PITCH_MIN, PITCH_MAX)
      st.updateNote(track.id, d.noteId, { start, pitch })
    } else if (d.type === 'resize') {
      const dSteps = Math.round(dx / zoom / snap) * snap
      const length = clamp(d.orig.length + dSteps, snap, tp.length - d.orig.start)
      st.updateNote(track.id, d.noteId, { length })
    } else {
      const val = clamp((d.type === 'vel' ? d.orig.velocity : d.orig.probability) - dy / 120, 0, 1)
      st.updateNote(track.id, d.noteId, d.type === 'vel' ? { velocity: val } : { probability: val })
    }
  }

  const onNotePointerUp = (e: React.PointerEvent, note: NoteEvent) => {
    const d = drag.current
    if (d && d.type === 'move') {
      const now = tp.notes.find((n) => n.id === d.noteId)
      if (now && now.pitch !== d.orig.pitch) void engine.previewNote(track.id, now.pitch, now.velocity)
    }
    drag.current = null
    void e
    void note
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-[#1d1d24] px-2 py-1">
        <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-dim">Piano Roll</span>
        <span className="text-[10px] text-dim">Snap</span>
        <select
          value={snap}
          onChange={(e) => setSnap(Number(e.target.value))}
          className="rounded border border-[#33333f] bg-[#1a1a21] px-1 py-0.5 text-[10px] text-txt"
        >
          <option value={1}>1/16</option>
          <option value={2}>1/8</option>
          <option value={4}>1/4</option>
        </select>
        <span className="text-[10px] text-dim">Zoom</span>
        <input
          type="range"
          min={14}
          max={48}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-24 accent-cyan-400"
        />
        <button
          onClick={() => {
            st.beginGesture()
            for (const n of tp.notes) {
              const q = Math.round(n.start / snap) * snap
              if (q !== n.start) st.updateNote(track.id, n.id, { start: clamp(q, 0, tp.length - 1) })
            }
          }}
          className="rounded border border-[#33333f] px-2 py-0.5 text-[10px] uppercase tracking-wider text-dim hover:text-txt"
        >
          Quantize
        </button>
        <span className="ml-auto text-[10px] text-dim">
          click: add · drag: move · edge: length · alt/right-click: delete
        </span>
      </div>

      <div ref={scrollRef} className="flex flex-1 overflow-auto">
        <div className="sticky left-0 z-10 shrink-0 border-r border-[#26262e] bg-[#131318]" style={{ width: 44 }}>
          {Array.from({ length: ROWS }, (_, i) => {
            const pitch = PITCH_MAX - i
            const black = isBlackKey(pitch)
            const isC = pitch % 12 === 0
            return (
              <div
                key={pitch}
                className={`flex cursor-pointer items-center justify-end border-b border-[#1d1d24] pr-1 text-[8px] font-num ${
                  black ? 'bg-[#0e0e12] text-dim/50' : 'bg-[#17171d] text-dim'
                }`}
                style={{ height: ROW_H }}
                onPointerDown={() => void engine.previewNote(track.id, pitch)}
              >
                {isC ? midiToName(pitch) : ''}
              </div>
            )
          })}
        </div>

        <div
          className="relative shrink-0"
          style={{
            width,
            height: ROWS * ROW_H,
            backgroundImage: `repeating-linear-gradient(to right, #26262e 0 1px, transparent 1px ${zoom * 4}px), repeating-linear-gradient(to right, #1c1c23 0 1px, transparent 1px ${zoom}px)`,
          }}
          onPointerDown={(e) => {
            if (editMode !== 'note') return
            const rect = e.currentTarget.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            const step = clamp(Math.floor(x / zoom / snap) * snap, 0, tp.length - 1)
            const pitch = clamp(PITCH_MAX - Math.floor(y / ROW_H), PITCH_MIN, PITCH_MAX)
            const note: NoteEvent = { id: uid(), pitch, start: step, length: snap, velocity: 0.8, probability: 1 }
            st.addNote(track.id, note)
            void engine.previewNote(track.id, pitch)
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {Array.from({ length: ROWS }, (_, i) => {
            const pitch = PITCH_MAX - i
            return (
              <div
                key={pitch}
                className={`pointer-events-none absolute left-0 right-0 border-b border-[#1d1d24]/60 ${
                  isBlackKey(pitch) ? 'bg-white/[0.015]' : ''
                } ${pitch % 12 === 0 ? 'border-b-[#33333f]' : ''}`}
                style={{ top: i * ROW_H, height: ROW_H }}
              />
            )
          })}

          {local >= 0 && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 bg-white/[0.06] ring-1 ring-white/15"
              style={{ left: local * zoom, width: zoom }}
            />
          )}

          {tp.notes.map((n) => (
            <div
              key={n.id}
              className="absolute cursor-grab touch-none rounded-[3px] border border-black/40"
              style={{
                left: n.start * zoom + 1,
                top: (PITCH_MAX - n.pitch) * ROW_H + 1,
                width: Math.max(n.length * zoom - 2, 6),
                height: ROW_H - 2,
                background:
                  editMode === 'prob'
                    ? `linear-gradient(to top, ${track.color}dd ${n.probability * 100}%, ${track.color}30 ${n.probability * 100}%)`
                    : track.color +
                      Math.round(clamp(0.35 + n.velocity * 0.65, 0, 1) * 255)
                        .toString(16)
                        .padStart(2, '0'),
                boxShadow: `0 0 5px ${track.color}55`,
              }}
              onPointerDown={(e) => onNotePointerDown(e, n)}
              onPointerMove={onNotePointerMove}
              onPointerUp={(e) => onNotePointerUp(e, n)}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            >
              {editMode === 'note' && n.length * zoom > 14 && (
                <div className="absolute right-0 top-0 bottom-0 w-[6px] cursor-ew-resize rounded-r-[3px] bg-black/25" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
