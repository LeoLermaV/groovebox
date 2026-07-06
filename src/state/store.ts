import { create } from 'zustand'
import type {
  DrumStep, EditMode, NoteEvent, Pattern, Project, StepCount, SynthParams, Track, TrackPattern,
} from '../types'
import { NUM_PATTERNS } from '../types'
import { defaultSynth, SYNTH_PRESETS } from '../lib/presets'
import { generateDrums, generateNotes, randomPatch, type DrumStyle } from '../lib/generators'
import { uid } from '../lib/util'

const MAX_UNDO = 100
export const AUTOSAVE_KEY = 'groovebox-autosave'

function emptyTrackPattern(): TrackPattern {
  return {
    length: 16,
    notes: [],
    drums: Array.from({ length: 8 }, () =>
      Array.from({ length: 64 }, (): DrumStep => ({ on: false, velocity: 0.8, probability: 1 })),
    ),
  }
}

function makeTrack(name: string, color: string, kind: Track['kind'], synth: SynthParams): Track {
  return { id: uid(), name, color, kind, muted: false, solo: false, volume: -6, pan: 0, synth }
}

export function createDefaultProject(): Project {
  const tracks: Track[] = [
    makeTrack('Drums', '#ff9f1c', 'drum', defaultSynth()),
    makeTrack('Bass', '#00ff9f', 'synth', structuredClone(SYNTH_PRESETS['Deep Bass'])),
    makeTrack('Lead', '#00e5ff', 'synth', structuredClone(SYNTH_PRESETS['Neon Lead'])),
    makeTrack('Pad', '#b967ff', 'synth', structuredClone(SYNTH_PRESETS['Glass Pad'])),
    makeTrack('Keys', '#ff4d88', 'synth', structuredClone(SYNTH_PRESETS['EP Keys'])),
    makeTrack('Pluck', '#ffd60a', 'synth', structuredClone(SYNTH_PRESETS['Pluck'])),
    makeTrack('Arp', '#7bff4d', 'synth', structuredClone(SYNTH_PRESETS['Hoover'])),
    makeTrack('FX', '#ff6b4d', 'synth', structuredClone(SYNTH_PRESETS['Noise Riser'])),
  ]

  const patterns: Pattern[] = Array.from({ length: NUM_PATTERNS }, (_, i) => ({
    id: uid(),
    name: `P${i + 1}`,
    tracks: Object.fromEntries(tracks.map((t) => [t.id, emptyTrackPattern()])),
  }))

  // Seed pattern 1 with a simple house groove so play makes sound immediately.
  const p1 = patterns[0].tracks
  const drums = p1[tracks[0].id].drums
  for (const s of [0, 4, 8, 12]) drums[0][s] = { on: true, velocity: 1, probability: 1 }
  for (const s of [2, 6, 10, 14]) drums[2][s] = { on: true, velocity: 0.7, probability: 1 }
  for (const s of [4, 12]) drums[4][s] = { on: true, velocity: 0.9, probability: 1 }
  for (const s of [7, 15]) drums[6][s] = { on: true, velocity: 0.5, probability: 0.7 }

  const bassNotes: Array<[number, number, number]> = [
    [0, 33, 2], [3, 33, 1], [6, 36, 2], [10, 31, 2], [14, 33, 2],
  ]
  p1[tracks[1].id].notes = bassNotes.map(([start, pitch, length]) => ({
    id: uid(), pitch, start, length, velocity: 0.85, probability: 1,
  }))

  return {
    version: 1,
    name: 'Untitled',
    bpm: 124,
    swing: 0,
    humanize: 0,
    loop: true,
    metronome: false,
    countIn: false,
    tracks,
    patterns,
    chain: [],
    chainOn: false,
    master: {
      eq: { low: 0, mid: 0, high: 0 },
      comp: { on: true, threshold: -18, ratio: 3, attack: 0.01, release: 0.2 },
      limiter: { on: true, threshold: -1 },
      volume: -3,
    },
  }
}

export type BottomTab = 'editor' | 'synth' | 'mixer' | 'viz'

interface StoreState {
  project: Project
  past: Project[]
  future: Project[]
  currentPattern: number
  selectedTrackId: string
  selectedDrumLane: number
  editMode: EditMode
  bottomTab: BottomTab
  clipboard: Pattern | null
  isPlaying: boolean
  isRecording: boolean
  playStep: number

  setProject: (p: Project) => void
  beginGesture: () => void
  updateProject: (patch: Partial<Project>, withCommit?: boolean) => void
  setTrack: (trackId: string, patch: Partial<Track>, withCommit?: boolean) => void
  setSynth: (trackId: string, synth: SynthParams, withCommit?: boolean) => void
  selectTrack: (trackId: string) => void
  setSelectedDrumLane: (lane: number) => void
  setEditMode: (m: EditMode) => void
  setBottomTab: (t: BottomTab) => void

  toggleStep: (trackId: string, step: number) => void
  updateNote: (trackId: string, noteId: string, patch: Partial<NoteEvent>, withCommit?: boolean) => void
  addNote: (trackId: string, note: NoteEvent, withCommit?: boolean) => void
  deleteNote: (trackId: string, noteId: string) => void
  recordNote: (trackId: string, pitch: number, step: number, velocity: number) => void
  toggleDrum: (trackId: string, lane: number, step: number) => void
  updateDrumStep: (trackId: string, lane: number, step: number, patch: Partial<DrumStep>, withCommit?: boolean) => void
  setPatternLength: (trackId: string, length: StepCount) => void

  selectPattern: (i: number) => void
  copyPattern: () => void
  pastePattern: () => void
  duplicatePattern: () => void
  clearPattern: () => void
  toggleChainOn: () => void
  appendChain: (i: number) => void
  clearChain: () => void

  genDrums: (trackId: string, style: DrumStyle) => void
  genNotes: (trackId: string) => void
  genPatch: (trackId: string) => void

  undo: () => void
  redo: () => void

  setIsPlaying: (v: boolean) => void
  setIsRecording: (v: boolean) => void
  setPlayStep: (v: number) => void
}

function loadAutosave(): Project | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Project
    if (p.version !== 1 || !Array.isArray(p.tracks) || p.tracks.length === 0) return null
    return p
  } catch {
    return null
  }
}

export const useStore = create<StoreState>()((set, get) => {
  const initial = loadAutosave() ?? createDefaultProject()

  // Snapshots store the previous project by reference: every mutation below is
  // immutable-by-path, so history entries share structure instead of deep-cloning
  // ~33k objects per edit (measured ~30ms + 1.7MB per structuredClone).
  const snapshot = () => {
    const { project, past } = get()
    set({ past: [...past.slice(-(MAX_UNDO - 1)), project], future: [] })
  }

  const mutTrackPattern = (trackId: string, fn: (tp: TrackPattern) => TrackPattern) => {
    const { project, currentPattern } = get()
    const patterns = project.patterns.map((p, i) => {
      if (i !== currentPattern) return p
      return { ...p, tracks: { ...p.tracks, [trackId]: fn(p.tracks[trackId]) } }
    })
    set({ project: { ...project, patterns } })
  }

  return {
    project: initial,
    past: [],
    future: [],
    currentPattern: 0,
    selectedTrackId: initial.tracks[0].id,
    selectedDrumLane: 0,
    editMode: 'note',
    bottomTab: 'editor',
    clipboard: null,
    isPlaying: false,
    isRecording: false,
    playStep: -1,

    setProject: (p) => set({ project: p, past: [], future: [], currentPattern: 0, selectedTrackId: p.tracks[0].id }),
    beginGesture: snapshot,
    updateProject: (patch, withCommit = true) => {
      if (withCommit) snapshot()
      set({ project: { ...get().project, ...patch } })
    },
    setTrack: (trackId, patch, withCommit = true) => {
      if (withCommit) snapshot()
      const { project } = get()
      set({
        project: {
          ...project,
          tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
        },
      })
    },
    setSynth: (trackId, synth, withCommit = false) => {
      if (withCommit) snapshot()
      const { project } = get()
      set({
        project: {
          ...project,
          tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, synth } : t)),
        },
      })
    },
    selectTrack: (trackId) => set({ selectedTrackId: trackId }),
    setSelectedDrumLane: (lane) => set({ selectedDrumLane: lane }),
    setEditMode: (m) => set({ editMode: m }),
    setBottomTab: (t) => set({ bottomTab: t }),

    toggleStep: (trackId, step) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => {
        const existing = tp.notes.find((n) => n.start === step)
        if (existing) return { ...tp, notes: tp.notes.filter((n) => n.start !== step) }
        const prev = [...tp.notes].sort((a, b) => b.start - a.start)[0]
        const pitch = prev ? prev.pitch : 48
        return {
          ...tp,
          notes: [...tp.notes, { id: uid(), pitch, start: step, length: 1, velocity: 0.8, probability: 1 }],
        }
      })
    },
    updateNote: (trackId, noteId, patch, withCommit = false) => {
      if (withCommit) snapshot()
      mutTrackPattern(trackId, (tp) => ({
        ...tp,
        notes: tp.notes.map((n) => (n.id === noteId ? { ...n, ...patch } : n)),
      }))
    },
    addNote: (trackId, note, withCommit = true) => {
      if (withCommit) snapshot()
      mutTrackPattern(trackId, (tp) => ({ ...tp, notes: [...tp.notes, note] }))
    },
    deleteNote: (trackId, noteId) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => ({ ...tp, notes: tp.notes.filter((n) => n.id !== noteId) }))
    },
    recordNote: (trackId, pitch, step, velocity) => {
      mutTrackPattern(trackId, (tp) => {
        if (tp.notes.some((n) => n.start === step && n.pitch === pitch)) return tp
        return {
          ...tp,
          notes: [...tp.notes, { id: uid(), pitch, start: step, length: 1, velocity, probability: 1 }],
        }
      })
    },
    toggleDrum: (trackId, lane, step) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => {
        const drums = tp.drums.map((row, i) =>
          i === lane ? row.map((s, j) => (j === step ? { ...s, on: !s.on } : s)) : row,
        )
        return { ...tp, drums }
      })
    },
    updateDrumStep: (trackId, lane, step, patch, withCommit = false) => {
      if (withCommit) snapshot()
      mutTrackPattern(trackId, (tp) => {
        const drums = tp.drums.map((row, i) =>
          i === lane ? row.map((s, j) => (j === step ? { ...s, ...patch } : s)) : row,
        )
        return { ...tp, drums }
      })
    },
    setPatternLength: (trackId, length) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => ({ ...tp, length }))
    },

    selectPattern: (i) => set({ currentPattern: i }),
    copyPattern: () => {
      const { project, currentPattern } = get()
      set({ clipboard: structuredClone(project.patterns[currentPattern]) })
    },
    pastePattern: () => {
      const { project, currentPattern, clipboard } = get()
      if (!clipboard) return
      snapshot()
      const patterns = project.patterns.map((p, i) =>
        i === currentPattern ? { ...structuredClone(clipboard), id: p.id, name: p.name } : p,
      )
      set({ project: { ...project, patterns } })
    },
    duplicatePattern: () => {
      const { project, currentPattern } = get()
      const target = (currentPattern + 1) % project.patterns.length
      snapshot()
      const src = structuredClone(project.patterns[currentPattern])
      const patterns = project.patterns.map((p, i) =>
        i === target ? { ...src, id: p.id, name: p.name } : p,
      )
      set({ project: { ...project, patterns }, currentPattern: target })
    },
    clearPattern: () => {
      const { project, currentPattern } = get()
      snapshot()
      const patterns = project.patterns.map((p, i) => {
        if (i !== currentPattern) return p
        return {
          ...p,
          tracks: Object.fromEntries(
            Object.entries(p.tracks).map(([id, tp]) => {
              const fresh = emptyTrackPattern()
              fresh.length = tp.length
              return [id, fresh]
            }),
          ),
        }
      })
      set({ project: { ...project, patterns } })
    },
    toggleChainOn: () => {
      const { project } = get()
      set({ project: { ...project, chainOn: !project.chainOn } })
    },
    appendChain: (i) => {
      const { project } = get()
      if (project.chain.length >= 16) return
      set({ project: { ...project, chain: [...project.chain, i] } })
    },
    clearChain: () => {
      const { project } = get()
      set({ project: { ...project, chain: [] } })
    },

    genDrums: (trackId, style) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => ({ ...tp, drums: generateDrums(style, tp.length) }))
    },
    genNotes: (trackId) => {
      snapshot()
      mutTrackPattern(trackId, (tp) => ({ ...tp, notes: generateNotes(tp.length) }))
    },
    genPatch: (trackId) => {
      snapshot()
      const { project } = get()
      set({
        project: {
          ...project,
          tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, synth: randomPatch() } : t)),
        },
      })
    },

    undo: () => {
      const { past, future, project } = get()
      if (past.length === 0) return
      const prev = past[past.length - 1]
      set({
        project: prev,
        past: past.slice(0, -1),
        future: [project, ...future.slice(0, MAX_UNDO - 1)],
      })
    },
    redo: () => {
      const { past, future, project } = get()
      if (future.length === 0) return
      const next = future[0]
      set({
        project: next,
        future: future.slice(1),
        past: [...past.slice(-(MAX_UNDO - 1)), project],
      })
    },

    setIsPlaying: (v) => set({ isPlaying: v, playStep: v ? get().playStep : -1 }),
    setIsRecording: (v) => set({ isRecording: v }),
    setPlayStep: (v) => set({ playStep: v }),
  }
})
