import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore, type BottomTab } from '../state/store'
import { engine } from '../audio/engine'
import type { StepCount } from '../types'
import { DRUM_STYLES, type DrumStyle } from '../lib/generators'
import TransportBar from './TransportBar'
import PatternBar from './PatternBar'
import Sequencer from './Sequencer'
import PianoRoll from './PianoRoll'
import DrumGrid from './DrumGrid'
import SynthEditor from './SynthEditor'
import MixerView from './MixerView'
import Visualizers from './Visualizers'

const LOWER_ROW: Record<string, number> = {
  z: 48, s: 49, x: 50, d: 51, c: 52, v: 53, g: 54, b: 55, h: 56, n: 57, j: 58, m: 59,
  ',': 60, l: 61, '.': 62, ';': 63, '/': 64,
}
const UPPER_ROW: Record<string, number> = {
  q: 60, w: 62, e: 64, r: 65, t: 67, y: 69, u: 71, i: 72, o: 74, p: 76,
}
const DRUM_KEYS: Record<string, number> = {
  q: 0, w: 1, e: 2, r: 3, t: 4, y: 5, u: 6, i: 7,
}

function isTypingTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

function useKeyboard() {
  useEffect(() => {
    const held = new Set<string>()

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e)) return
      const st = useStore.getState()

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) st.redo()
        else st.undo()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        const blob = new Blob([JSON.stringify(st.project, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${st.project.name}.json`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        return
      }
      if (e.metaKey || e.ctrlKey) return

      if (e.code === 'Space') {
        e.preventDefault()
        void engine.togglePlay()
        return
      }
      if (e.key === 'R') {
        st.setIsRecording(!st.isRecording)
        return
      }
      if (e.key === 'M') {
        st.updateProject({ metronome: !st.project.metronome }, false)
        return
      }
      if (/^[1-8]$/.test(e.key)) {
        const track = st.project.tracks[Number(e.key) - 1]
        if (track) st.selectTrack(track.id)
        return
      }

      if (e.repeat) return
      const key = e.key.toLowerCase()
      const track = st.project.tracks.find((t) => t.id === st.selectedTrackId)
      if (!track) return

      if (track.kind === 'drum' && key in DRUM_KEYS) {
        const gmLaneNotes = [36, 38, 42, 46, 39, 45, 37, 49]
        void engine.noteOn(gmLaneNotes[DRUM_KEYS[key]])
        return
      }
      const pitch = LOWER_ROW[key] ?? (track.kind === 'synth' ? UPPER_ROW[key] : undefined)
      if (pitch !== undefined) {
        held.add(key)
        void engine.noteOn(pitch)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if (!held.delete(key)) return
      const pitch = LOWER_ROW[key] ?? UPPER_ROW[key]
      if (pitch !== undefined) engine.noteOff(pitch)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])
}

const TABS: Array<{ id: BottomTab; label: string }> = [
  { id: 'editor', label: 'Editor' },
  { id: 'synth', label: 'Synth' },
  { id: 'mixer', label: 'Mixer' },
  { id: 'viz', label: 'Scope' },
]

function BottomPanel() {
  const tab = useStore((s) => s.bottomTab)
  const editMode = useStore((s) => s.editMode)
  const track = useStore((s) => s.project.tracks.find((t) => t.id === s.selectedTrackId))
  const tp = useStore((s) => (track ? s.project.patterns[s.currentPattern].tracks[track.id] : undefined))
  const st = useStore.getState()

  if (!track) return null

  return (
    <div className="glass flex h-[340px] shrink-0 flex-col border-t border-[#26262e]">
      <div className="flex items-center gap-1 border-b border-[#1d1d24] px-2 py-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => st.setBottomTab(t.id)}
            className={`rounded-md px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] transition-colors ${
              tab === t.id ? 'bg-[#26262e] text-txt' : 'text-dim hover:text-txt'
            }`}
          >
            {t.label}
          </button>
        ))}

        <span className="ml-3 rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: `${track.color}22`, color: track.color }}>
          {track.name}
        </span>

        <div className="ml-auto flex items-center gap-1">
          {(tab === 'editor' || tab === 'synth') && (
            <>
              <div className="mr-2 flex items-center gap-0.5 rounded-md border border-[#26262e] p-0.5">
                {(['note', 'vel', 'prob'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => st.setEditMode(m)}
                    className={`rounded px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                      editMode === m ? 'bg-cyan text-black' : 'text-dim hover:text-txt'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {tp && (
                <div className="mr-2 flex items-center gap-0.5 rounded-md border border-[#26262e] p-0.5">
                  {([16, 32, 64] as StepCount[]).map((len) => (
                    <button
                      key={len}
                      onClick={() => st.setPatternLength(track.id, len)}
                      className={`rounded px-2 py-0.5 text-[9px] font-bold ${
                        tp.length === len ? 'bg-orange text-black' : 'text-dim hover:text-txt'
                      }`}
                      title={`${len} steps`}
                    >
                      {len}
                    </button>
                  ))}
                </div>
              )}
              {track.kind === 'drum' ? (
                <div className="flex items-center gap-1">
                  <span className="text-[9px] uppercase tracking-wider text-orange">Pattern AI</span>
                  {DRUM_STYLES.map((s: DrumStyle) => (
                    <button
                      key={s}
                      onClick={() => st.genDrums(track.id, s)}
                      className="rounded-md border border-[#33333f] px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-dim hover:border-orange/50 hover:text-orange"
                      title={`Generate a ${s} pattern`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  onClick={() => st.genNotes(track.id)}
                  className="rounded-md border border-[#33333f] px-2 py-0.5 text-[9px] uppercase tracking-wider text-dim hover:border-orange/50 hover:text-orange"
                  title="Generate a random melodic pattern"
                >
                  ⚄ Gen notes
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${tab}-${track.id}-${track.kind}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.12 }}
            className="absolute inset-0"
          >
            {tab === 'editor' && (track.kind === 'drum' ? <DrumGrid track={track} /> : <PianoRoll track={track} />)}
            {tab === 'synth' &&
              (track.kind === 'drum' ? (
                <div className="flex h-full items-center justify-center text-xs text-dim">
                  Drum kit voices are built in — switch the track instrument to a synth to edit parameters.
                </div>
              ) : (
                <SynthEditor track={track} />
              ))}
            {tab === 'mixer' && <MixerView />}
            {tab === 'viz' && <Visualizers />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

export default function App() {
  useKeyboard()

  return (
    <div className="flex h-full flex-col bg-bg">
      <TransportBar />
      <PatternBar />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Sequencer />
      </div>
      <BottomPanel />
    </div>
  )
}
