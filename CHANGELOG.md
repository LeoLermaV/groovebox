# Changelog

All notable changes to the groovebox project. Dates are NZ time. No git history exists yet — this file is the authoritative record.

## [0.1.3] — 2026-07-06 (evening) — performance fixes

### Fixed
- **Undo snapshots no longer deep-clone the project.** `snapshot()`/`undo()`/`redo()` in `src/state/store.ts` pushed a `structuredClone` of the full project (~33k objects) on every edit — measured **29ms avg / 47ms max main-thread block per edit and ~1.7MB retained per snapshot** (up to ~340MB across the 100+100 undo/redo stacks). Since all project mutations are immutable-by-path, history now stores the previous project **by reference** (structural sharing). Measured after: **0.05ms avg, 0MB heap growth per snapshot**. This was the likely cause of "playback eventually stops" during editing sessions: per-edit stalls ate into the 100ms scheduler lookahead and GC/memory pressure compounded on this machine's fragile output stream. ⚠️ New hard invariant: **never mutate the project tree in place** — undo history shares references with it.
- **Mixer meters now share one rAF polling loop** (`src/components/MixerView.tsx`): module-level pub/sub; the loop starts with the first subscriber and stops with the last. Previously 9 independent rAF loops (up to 18 under dev StrictMode) — the leading suspect for the mixer-open silence (HANDOVER §4). Verified: meters animate, graph stays alive, playback continues across mixer open/close.

### Verified
- `npm run build` clean (strict tsc). Playwright behavioral run: undo/redo semantics intact (toggle/undo/redo cycle, gesture-scoped commit reverts 20 uncommitted updates in one undo, history immune to later edits); snapshot micro-benchmark before/after as above; 9 meters animating off the shared loop with transport running.
- **Still needs the user's ears:** whether opening the Mixer is now audibly fine (instrumentation cannot detect this machine's output-stream death — HANDOVER §5).
- Ruled out during diagnosis (2.5 min instrumented playback): PolySynth voice leaks (Tone 15 GCs idle voices; stable 2 voices/layer), Transport bpm timeline growth from `sync()` (10 events after 301 project updates), Draw-event accumulation, heap growth during pure playback (flat 20–43MB, zero long tasks).

## [0.1.2] — 2026-07-06 (afternoon)

### Added
- `docs/study-guide/` — 10-part study guide (00–09) covering Web Audio fundamentals, synthesis, Tone.js, the scheduler design, state architecture, UI performance, file formats, audio debugging methodology, and a practice ladder. Written at the user's request; doubles as architecture documentation.
- `HANDOVER.md` + this changelog.

### Known issues (open)
- **Opening the Mixer tab silences all audio** (instant, total, persists after leaving the tab) on the user's machine. Instrumentation shows the audio graph still producing full-strength signal with the Mixer open — suspected output-stream death triggered by the mount burst / 9 concurrent meter rAF loops. Investigation state, hypothesis, and next steps in `HANDOVER.md` §4. **This is the top priority item.**

## [0.1.1] — 2026-07-06 (midday) — the silent-audio fix

### Fixed
- **Critical: no live audio output on the user's machine** ("one thump then nothing") despite a healthy graph — meters live, transport advancing, WAV export perfect. Root cause: on this macOS/Chrome combo, an AudioContext created at page load (suspended) and resumed on first click ends up with a silently dead output stream while reporting `running`. Fix: create a fresh `AudioContext` inside the first user gesture and hand it to Tone — `src/audio/engine.ts:31` (`Tone.setContext(new AudioContext({ latencyHint: 'interactive' }))` before `Tone.start()`). The adjacent comment explains why; do not remove it as a "cleanup". Full diagnosis narrative: `docs/study-guide/08-debugging-audio.md`.

### Added
- Dev-only debug hook in `src/main.tsx`: `window.__gb = { useStore, engine, Tone }` (guarded by `import.meta.env.DEV`). Used by all instrumented Playwright diagnostics; keep it.

### Diagnostics knowledge gained (see HANDOVER §5–6)
- Playwright launches browsers with `--mute-audio` by default — listening tests require `ignoreDefaultArgs: ['--mute-audio']`.
- `afplay`/`say` confirmed OS audio path independent of browsers; differential tone injection (fresh context vs Tone's context vs Tone destination) isolated the dead link.

## [0.1.0] — 2026-07-06 (morning) — initial build

### Added
- Full application built from the user's spec, from scratch, in `projects/groovebox`:
  - **Stack:** Vite 6, React 18, TypeScript (strict), Tailwind v4 (`@tailwindcss/vite`), Tone.js 15, Zustand 5, Framer Motion 12.
  - **Sequencer:** 8 tracks; 16/32/64 steps per track (polymetric); per-step velocity & probability (Note/Vel/Prob edit modes); swing & humanize; 8 patterns with copy/paste/duplicate/clear and chain mode; loop toggle; seeded demo house pattern.
  - **Synth engine** (`src/audio/chains.ts`): dual osc (sine/saw/square/tri/noise) + detune/octave, unison via fat oscillators + spread, glide (mono mode), amp ADSR, LP/HP/BP filter + resonance, filter envelope (paraphonic, octave-scaled), LFO → filter/amp/pan, FX chain distortion → bitcrusher → chorus → delay → reverb (wet-based bypass); structural-rebuild vs in-place param update split.
  - **Drum kit:** 8 synthesized lanes (kick/snare/CH/OH/clap/tom/perc/FX) — MembraneSynth/NoiseSynth/MetalSynth recipes, no samples.
  - **Editors:** piano roll (add/move/resize/delete, snap, zoom, quantize, velocity/probability painting) and 8-lane drum grid.
  - **Mixer:** per-track fader/pan/mute/solo/meter; master EQ3 + compressor + limiter + volume + meter.
  - **Transport:** play/stop/record, BPM 40–250 (drag/scroll), metronome, 1-bar count-in; lookahead scheduling (0.1s) via Tone Transport; playhead synced through `Tone.Draw`.
  - **Visualizers:** canvas oscilloscope + spectrum (rAF, devicePixelRatio-aware).
  - **State:** Zustand store; immutable project document; undo/redo (100 snapshots, gesture-scoped commits); autosave to localStorage (1s debounce) with restore-on-load.
  - **I/O:** project save/load as JSON; WAV export via `Tone.Offline` reusing the same chain classes (16-bit PCM encoder in `src/audio/render.ts`); MIDI export (format-1 SMF, hand-rolled VLQ writer, GM drum mapping, `src/lib/midiExport.ts`).
  - **Input:** keyboard shortcuts (Space, ⇧R, ⇧M, 1–8, ⌘Z/⇧⌘Z, ⌘S); musical typing (z-row chromatic C3+, q-row = drum lanes on drum tracks / upper octave on synth tracks); Web MIDI in with GM drum-note mapping and record-to-grid quantization.
  - **Generators:** style-weighted drum patterns (house/techno/hiphop/breaks/dnb — "Pattern AI"), scale-based melody generator, random synth patch.
  - **Presets:** 9 factory synth presets + user presets in localStorage.

### Fixed (during initial build/verification)
- `Tone.BitCrusher` constructor takes bits only; `wet` set post-construction (TS overload error).
- Piano roll initial scroll now centers on the track's existing notes instead of C4.
- MIDI export channel assignment simplified (skip channel 10 for synth tracks).

### Explicitly skipped
- PWA/offline support (the only spec nice-to-have not implemented — needs service worker + manifest; noted to user).

### Verified
- `npm run build` clean (strict tsc + Vite; chunk-size warning from Tone.js is benign).
- Headless Playwright smoke: zero console errors; playback with moving playhead; scope/spectrum live; all tabs render; MIDI and WAV downloads produced (WAV duration matched expected loop length + reverb tail).
