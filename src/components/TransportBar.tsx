import { useRef, useState } from 'react'
import { useStore } from '../state/store'
import { engine } from '../audio/engine'
import { renderPatternToWav } from '../audio/render'
import { exportMidi } from '../lib/midiExport'
import { clamp, download } from '../lib/util'
import { Knob, Toggle } from './controls'
import type { Project } from '../types'

function BpmControl() {
  const bpm = useStore((s) => s.project.bpm)
  const { updateProject, beginGesture } = useStore.getState()
  const drag = useRef({ startY: 0, startBpm: 120 })

  return (
    <div
      className="flex cursor-ns-resize select-none flex-col items-center rounded-lg border border-[#33333f] bg-[#1a1a21] px-3 py-1 touch-none"
      onPointerDown={(e) => {
        ;(e.target as Element).setPointerCapture(e.pointerId)
        drag.current = { startY: e.clientY, startBpm: bpm }
        beginGesture()
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 1) return
        const dy = drag.current.startY - e.clientY
        const next = clamp(Math.round(drag.current.startBpm + dy * (e.shiftKey ? 0.1 : 0.5)), 40, 250)
        if (next !== bpm) updateProject({ bpm: next }, false)
      }}
      onWheel={(e) => {
        updateProject({ bpm: clamp(bpm + (e.deltaY < 0 ? 1 : -1), 40, 250) }, false)
      }}
      title="Drag or scroll to change BPM"
    >
      <span className="font-num text-xl font-bold leading-none text-green">{bpm}</span>
      <span className="text-[9px] uppercase tracking-widest text-dim">bpm</span>
    </div>
  )
}

export default function TransportBar() {
  const isPlaying = useStore((s) => s.isPlaying)
  const isRecording = useStore((s) => s.isRecording)
  const project = useStore((s) => s.project)
  const currentPattern = useStore((s) => s.currentPattern)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const [exporting, setExporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const st = useStore.getState()

  const exportWav = async () => {
    if (exporting) return
    setExporting(true)
    try {
      engine.stop()
      const blob = await renderPatternToWav(project, currentPattern, 2)
      download(`${project.name}-P${currentPattern + 1}.wav`, blob)
    } catch (err) {
      console.error('WAV export failed', err)
      alert('WAV export failed — see console for details.')
    } finally {
      setExporting(false)
    }
  }

  const loadFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const p = JSON.parse(reader.result as string) as Project
        if (p.version !== 1 || !Array.isArray(p.tracks) || !Array.isArray(p.patterns)) {
          throw new Error('not a groovebox project')
        }
        engine.stop()
        st.setProject(p)
      } catch (err) {
        console.error('Failed to load project', err)
        alert('Invalid project file.')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="glass flex items-center gap-3 px-3 py-2">
      <div className="mr-1 flex items-baseline gap-1">
        <span className="text-sm font-black tracking-[0.25em] text-txt">GROOVE</span>
        <span className="text-sm font-black tracking-[0.25em] text-green">BOX</span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={() => void engine.togglePlay()}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm transition-colors ${
            isPlaying
              ? 'border-transparent bg-green text-black neon-green'
              : 'border-[#33333f] text-green hover:border-green/60'
          }`}
          title="Play/Stop (Space)"
        >
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <button
          onClick={() => engine.stop()}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#33333f] text-txt hover:border-[#4a4a58]"
          title="Stop"
        >
          ■
        </button>
        <button
          onClick={() => st.setIsRecording(!isRecording)}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm transition-colors ${
            isRecording
              ? 'border-transparent bg-[#ff4d4d] text-black shadow-[0_0_10px_rgba(255,77,77,0.6)]'
              : 'border-[#33333f] text-[#ff4d4d] hover:border-[#ff4d4d]/60'
          }`}
          title="Record arm (R)"
        >
          ●
        </button>
      </div>

      <BpmControl />

      <div className="flex items-center gap-1">
        <Knob
          label="Swing"
          value={project.swing}
          min={0}
          max={1}
          onStart={st.beginGesture}
          onChange={(v) => st.updateProject({ swing: v }, false)}
          format={(v) => `${Math.round(v * 100)}%`}
          color="#ff9f1c"
          size={36}
        />
        <Knob
          label="Human"
          value={project.humanize}
          min={0}
          max={1}
          onStart={st.beginGesture}
          onChange={(v) => st.updateProject({ humanize: v }, false)}
          format={(v) => `${Math.round(v * 100)}%`}
          color="#ff9f1c"
          size={36}
        />
      </div>

      <div className="flex items-center gap-1.5">
        <Toggle on={project.loop} onClick={() => st.updateProject({ loop: !project.loop }, false)} label="Loop" color="#00e5ff" title="Loop pattern" />
        <Toggle on={project.metronome} onClick={() => st.updateProject({ metronome: !project.metronome }, false)} label="Metro" color="#00e5ff" title="Metronome (M)" />
        <Toggle on={project.countIn} onClick={() => st.updateProject({ countIn: !project.countIn }, false)} label="Count" color="#00e5ff" title="1-bar count-in when recording" />
      </div>

      <div className="mx-1 h-8 w-px bg-[#26262e]" />

      <input
        type="text"
        value={project.name}
        onChange={(e) => st.updateProject({ name: e.target.value }, false)}
        className="w-32 rounded-md border border-transparent bg-transparent px-2 py-1 text-xs text-txt hover:border-[#33333f] focus:border-cyan"
        spellCheck={false}
      />

      <div className="ml-auto flex items-center gap-1.5">
        <button
          onClick={() => st.undo()}
          disabled={!canUndo}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[11px] text-dim hover:text-txt disabled:opacity-30"
          title="Undo (⌘Z)"
        >
          ↩
        </button>
        <button
          onClick={() => st.redo()}
          disabled={!canRedo}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[11px] text-dim hover:text-txt disabled:opacity-30"
          title="Redo (⇧⌘Z)"
        >
          ↪
        </button>
        <div className="mx-1 h-8 w-px bg-[#26262e]" />
        <button
          onClick={() => download(`${project.name}.json`, new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }))}
          className="rounded-md border border-[#33333f] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-dim hover:border-green/50 hover:text-green"
          title="Save project (⌘S)"
        >
          Save
        </button>
        <button
          onClick={() => fileRef.current?.click()}
          className="rounded-md border border-[#33333f] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-dim hover:border-cyan/50 hover:text-cyan"
        >
          Load
        </button>
        <button
          onClick={() => download(`${project.name}-P${currentPattern + 1}.mid`, exportMidi(project, currentPattern))}
          className="rounded-md border border-[#33333f] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-dim hover:border-orange/50 hover:text-orange"
        >
          MIDI
        </button>
        <button
          onClick={() => void exportWav()}
          disabled={exporting}
          className="rounded-md border border-[#33333f] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-dim hover:border-orange/50 hover:text-orange disabled:opacity-40"
        >
          {exporting ? 'Rendering…' : 'WAV'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) loadFile(f)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
