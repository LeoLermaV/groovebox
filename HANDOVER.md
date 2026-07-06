# GROOVEBOX — Agent Handover Document

**Last updated:** 2026-07-06
**Location:** `~/Documents/claude/projects/groovebox` (⚠️ not a git repo yet — no history to consult; this doc and `CHANGELOG.md` are the history)
**Status:** Feature-complete v0.1, verified working end-to-end, **one open bug** (see below — read it before touching anything audio-related).

---

## 1. What this is

A client-side browser groovebox (Ableton Session View × FL step sequencer × Elektron/Novation hardware idioms), built to a detailed spec from the user. React 18 + TypeScript + Vite 6 + Tailwind v4 + Tone.js 15 + Zustand 5 + Framer Motion. No backend, no external services; persistence is localStorage + JSON file export.

Feature surface: 8-track step sequencer (16/32/64 steps per track, polymetric), per-step velocity/probability, swing/humanize, 8 patterns + chaining, full subtractive synth per track (2 osc/unison/filter+env/LFO/5 FX), synthesized drum kit (8 lanes), piano roll, mixer (per-track + master EQ/comp/limiter), scope/spectrum, save/load/autosave, undo/redo, WAV + MIDI export, keyboard shortcuts + musical typing, Web MIDI in with record, preset browser, random patch + style-based drum generators. PWA/offline was the one spec nice-to-have deliberately skipped.

## 2. Commands

```bash
npm run dev        # Vite dev server → http://localhost:5173
npm run build      # tsc --noEmit (strict) && vite build  ← the verification gate
```

User runs fish shell on macOS. Node v22. Dependencies are installed.

## 3. Architecture in one page

The document is **pure, serializable data**; the audio graph and the React UI are both *renderers* of it.

```
                 ┌─────────────────────────────────────────┐
                 │  Zustand store (src/state/store.ts)     │
                 │  project (immutable doc) + UI state     │
                 │  + undo/redo snapshot stacks            │
                 └───────┬──────────────────────┬──────────┘
         writes ▲        │ subscribe+identity   │ getState() every 16th note (pull)
                │        ▼ diff (push)          ▼
        ┌───────┴─────┐  ┌──────────────────────────────────┐
        │ React UI    │  │ Engine singleton (audio/engine.ts)│
        │ components/ │  │  Transport.scheduleRepeat('16n')  │
        └─────────────┘  │  → onStep(time): read state,      │
                         │    trigger notes at `time`        │
                         │  ← playhead via Tone.Draw         │
                         └───────────┬──────────────────────┘
                                     ▼
                  TrackChain ×8 / MasterChain (audio/chains.ts)
                  context-agnostic → reused by render.ts (WAV export)
```

**Three loops** (ask "which loop am I in?" before editing anything):
1. Audio thread — configured, never coded directly.
2. Scheduler — `engine.ts:79 onStep()`, every 16th note, schedules ~100ms ahead (lookAhead 0.1). Reads store, never writes domain state. Swing = delay odd 16ths; humanize = +0..20ms random; probability = skip roll — all applied at schedule time, data stays quantized.
3. UI — React for state-driven renders; rAF + direct style/canvas writes for continuous visuals (meters, scope, playhead). Hot paths bypass React entirely.

**Key invariants (violating these is how you break the app):**
- No Tone objects in the store; no store writes from `onStep` except via `Tone.getDraw().schedule`.
- All project mutations are immutable-by-path (`mutTrackPattern` helper, `store.ts:158`) — engine sync, React memoization, **and undo history** depend on it. As of 0.1.3 undo snapshots store the project **by reference** (no clones): an in-place mutation anywhere silently corrupts history.
- Param changes: continuous → in-place `.value`/`.set()` in `applyParams` (`chains.ts:222`); structural (osc type/unison/glide-mono/kind) → rebuild sources, detected via `structuralKey` (`chains.ts:134`).
- FX bypass = `wet = 0`, never disconnect (graph is static after build).
- Continuous UI gestures call `beginGesture()` once (one undo snapshot), then update with `withCommit=false`.
- **`engine.ts:31` — `Tone.setContext(new AudioContext(...))` inside the first user gesture. DO NOT REMOVE.** It looks redundant; it is not (§5).

**File-by-file:** `src/types.ts` (domain model — read first), `state/store.ts` (store + undo + autosave key), `audio/chains.ts` (TrackChain/MasterChain/drumkit), `audio/engine.ts` (transport/scheduler/MIDI/record), `audio/render.ts` (offline WAV), `lib/midiExport.ts` (SMF writer), `lib/generators.ts` ("Pattern AI" = weighted random per style, not an LLM), `lib/presets.ts`, `components/*` (thin; `controls.tsx` has the Knob/Fader drag primitives).

**Deliberate design trade-offs (not bugs):** paraphonic filter (one filter/track, env retriggered per note — groovebox-style, cheap); glide>0 switches track to mono/legato (portamento is meaningless across pooled poly voices); recording quantizes straight to the grid (no non-destructive offset).

A full 10-lesson study guide exists at `docs/study-guide/00-overview.md` — written for the user, but it doubles as deep architecture docs (lessons 04/05 = scheduler and state design; lesson 08 = the debugging method used on this project).

## 4. ⚠️ OPEN BUG: opening the Mixer tab kills audio

**Status update (0.1.3, 2026-07-06 evening):** two fixes landed — undo snapshots by reference (was ~30ms + 1.7MB per edit; likely the "eventually stops" cause) and a single shared meter rAF loop replacing the 9 independent loops that were the leading suspect below (next-steps item 2b + 4 done). Both verified instrumentally; **awaiting the user's listening test** to confirm whether the Mixer silence is gone. If it still reproduces, resume at step 3 (context/stream recreation).

**User report (reliable, confirmed via structured Q&A):** the *instant* the Mixer tab opens — no control touched — audio goes **completely silent and stays silent**, even after leaving the tab.

**What instrumentation already established (don't redo this):** with the Mixer open during playback, the *graph keeps producing full-strength signal* — transport `started`, playStep advancing, `master.waveform` peaks ~0.2–0.28 for 4+ seconds, zero console errors (scratchpad script `mixerbug.mjs`, output preserved in the session; technique in §6). So the graph/state/React layers are fine.

**Leading hypothesis:** output-stream death — same failure *class* as the fixed context bug (§5): context reports `running`, graph renders, OS receives nothing. Trigger is plausibly the Mixer mount starting **9 simultaneous rAF loops** each calling `Meter.getValue()` (`MixerView.tsx:7`), or the mount burst itself. Under React 18 StrictMode (dev) mount effects run twice → up to 18 loops briefly.

**Next steps, in order:**
1. Reproduce *audibly* with the user: unmuted real Chrome (see §6 — **must** pass `ignoreDefaultArgs: ['--mute-audio']`), play, open Mixer, ask user if it went silent. Confirm it's their-tab-reproducible, not session-specific.
2. Cheap experiments to bisect the trigger: (a) render MixerView with `Meter` components stubbed out — still breaks? (b) one shared rAF loop polling all meters instead of 9 independent loops; (c) production build (`npm run build && npm run preview`) to rule StrictMode double-effects in/out.
3. If it *is* stream death: check whether Tone's context is still `running` in the user's broken tab (`window.__gb` debug hook, dev-only, exposes `{ useStore, engine, Tone }` — added in `main.tsx`). If running-but-silent again, options: recreate context + rebuild graph on visibility of failure (heavy), or eliminate the trigger (meter refactor, likely sufficient).
4. Likely durable improvement regardless: **one shared meter-polling rAF** in engine or a tiny pub/sub, meters as dumb subscribers. 9 independent loops is wasteful anyway.

**Do not** conclude "cannot reproduce, closing" from headless/scripted runs alone — this machine's failures are only observable by human ears (§5). The user is responsive and can listen on request.

## 5. War story you must know (fixed, but shapes everything)

Original symptom: app fully silent for the user ("one thump then nothing") while *every* probe looked healthy — meters live, WAV export perfect, context `running`. Root cause: **on this Mac (macOS 14/Chrome), an AudioContext created at page load and resumed later gets a silently dead output stream.** Diagnosed by differential tone injection (fresh-gesture context audible; Tone's load-time context inaudible, even bypassing the whole app graph). Fix: create the context *inside the first user gesture* — `engine.ts:31`. Full write-up: `docs/study-guide/08-debugging-audio.md`. Two corollaries: (1) `state === 'running'` does **not** guarantee sound on this machine; (2) any new "silence" bug here should be triaged with the ladder in that doc, and the open Mixer bug (§4) smells like the same class.

## 6. Verification playbook

- **Static:** `npm run build` must pass (strict tsc). Zero-warning baseline except a chunk-size notice (Tone is big; benign).
- **Behavioral:** Playwright scripts against the dev server. The session's scripts live in an *ephemeral* scratchpad — recreate from this template:
  ```js
  import { chromium } from 'playwright'   // npm i playwright in a temp dir; npx playwright install chromium
  const browser = await chromium.launch({ headless: false, channel: 'chrome',
    ignoreDefaultArgs: ['--mute-audio'] })          // ← without this, listening tests are INVALID
  const page = await browser.newPage()
  await page.goto('http://localhost:5173')
  await page.waitForFunction(() => window.__gb !== undefined)  // dev debug hook
  await page.click('button[title="Play/Stop (Space)"]')
  // sample state: page.evaluate(() => { const {useStore, engine, Tone} = window.__gb; ... })
  // engine.master.waveform.getValue() → Float32Array; peak>0.05 ≈ signal present
  ```
- **Audible truth:** only the user's ears. Ask; they respond quickly ("mate" register, NZ).
- macOS has no `timeout` command; poll with a `for` loop + `curl -sf localhost:5173`.

## 7. Conventions & user context

- Per repo `CLAUDE.md`/`AGENTS.md`: fish shell, explore-then-plan-then-code, production-grade error handling, **no comments unless non-obvious** (the `engine.ts:31` comment is there *because* it's non-obvious), don't add files the user didn't ask for, `file:line` references in answers.
- User is a DX/platform engineer (TradeMe) — technically strong, new to audio programming; the study guide exists because they asked "how did you even start building this?". Explain audio concepts when relevant; don't explain React/TS.
- Known cosmetic quirks, low priority: demo bass preset is subsonic on laptop speakers (harmonics only — by design, sounds right on headphones); favicon 404 in console (harmless); `Sequencer.tsx` drum-track row edits only the selected drum lane (by design; full editing in the Drum editor).
