# Groovebox Study Guide

A guided tour of everything you need to understand (and eventually rebuild from scratch) the browser music app in this repo. You already know Vite/React/TS, so this guide spends its time on the parts that are genuinely new: digital audio, synthesis, real-time scheduling, and the architecture that keeps a UI framework and an audio thread from fighting each other.

## The honest answer to "how did you even start building this?"

Not by starting with the UI. The build order was:

1. **Data model first** (`src/types.ts`) — what *is* a project? Tracks, patterns, steps, notes, synth parameters. Everything else is a projection of this. If you get this right, the UI and the audio engine are both "just renderers" of the same state.
2. **State store** (`src/state/store.ts`) — a single Zustand store holding the project plus UI state, with undo/redo designed in from the start (retrofitting undo is miserable).
3. **Audio graph classes** (`src/audio/chains.ts`) — plain TypeScript classes that build Tone.js node graphs. Deliberately framework-free and context-agnostic so the same code drives live playback *and* offline WAV rendering.
4. **The scheduler** (`src/audio/engine.ts`) — the heart of the app. A callback fired every 16th note that reads the current state and schedules sounds slightly in the future. Understanding *why* it works this way is lesson 04.
5. **UI last** — components are thin: they read the store, render it, and write back. The few "hot" visuals (meters, playhead, scope) bypass React entirely.

The other secret: **domain knowledge compresses the problem**. "Build a synth" sounds enormous until you know that 90% of subtractive synths are the same six boxes (oscillator → filter → amp, modulated by envelopes and LFOs). Lesson 02 gives you that vocabulary; after it, the synth engine reads like a checklist.

## Reading order

| # | File | What you'll understand after |
|---|------|------------------------------|
| 01 | [web-audio-fundamentals.md](01-web-audio-fundamentals.md) | The audio graph, AudioParams, the two clocks, why scheduling works the way it does |
| 02 | [synthesis-basics.md](02-synthesis-basics.md) | Oscillators, envelopes, filters, LFOs, FX, drum synthesis — the musical DSP vocabulary |
| 03 | [tone-js.md](03-tone-js.md) | What Tone.js gives you over raw Web Audio, and the classes this app actually uses |
| 04 | [sequencer-timing.md](04-sequencer-timing.md) | The step scheduler: swing, humanize, probability, polymeter, chaining, recording |
| 05 | [state-architecture.md](05-state-architecture.md) | Zustand design, the React↔audio boundary, undo/redo, autosave |
| 06 | [ui-performance.md](06-ui-performance.md) | Staying at 60fps: canvas, rAF, memoization, drag interactions |
| 07 | [file-formats.md](07-file-formats.md) | WAV and MIDI files byte by byte; offline rendering |
| 08 | [debugging-audio.md](08-debugging-audio.md) | The silent-output debugging session from this repo, generalized into a method |
| 09 | [exercises-and-resources.md](09-exercises-and-resources.md) | A practice ladder from beep to groovebox, plus the resources worth your time |

## Map of the codebase

```
src/
  types.ts              ← the entire domain model (start here)
  state/store.ts        ← Zustand store: project + UI state + undo/redo
  audio/
    chains.ts           ← TrackChain / MasterChain / drum kit (pure Tone graphs)
    engine.ts           ← singleton: transport, per-step scheduler, MIDI in, record
    render.ts           ← offline WAV rendering (reuses chains.ts)
  lib/
    presets.ts          ← factory synth patches
    generators.ts       ← style-weighted drum generator, melody generator, random patch
    midiExport.ts       ← hand-rolled Standard MIDI File writer
    util.ts             ← uid, clamp, midi↔name
  components/           ← React. Thin. The interesting ones:
    Sequencer.tsx       ← main step grid + playhead overlay
    PianoRoll.tsx       ← pointer-event-driven note editing
    MixerView.tsx       ← faders + rAF-driven meters
    Visualizers.tsx     ← canvas oscilloscope/spectrum
    controls.tsx        ← Knob/Fader primitives (drag math)
```

## One mental model to rule them all

Everything in this app is one of three loops running at different rates:

1. **The audio render loop** (~344 times/sec at 44.1kHz, 128-sample blocks) — inside the browser's audio thread. You never write code here directly; you configure nodes and schedule parameter changes, and the thread does the math.
2. **The scheduler loop** (every 16th note, ~120ms at 124 BPM) — `engine.ts:79` `onStep()`. Runs on the main thread, but always schedules audio slightly *ahead*, so main-thread jitter never reaches your ears.
3. **The UI loop** (60fps rAF + React renders) — everything visual. Never allowed to block loop 2 for long, and never trusted with timing decisions.

Keep asking "which loop does this code belong to?" and both the codebase and the Web Audio API will feel a lot smaller.
