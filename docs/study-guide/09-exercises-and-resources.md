# 09 — The Practice Ladder & Resources

Reading builds recognition; only building builds skill. Here's the ladder I'd climb if I were learning this from zero — each rung is a complete, runnable thing, and each introduces exactly one new hard idea.

## The ladder

1. **Beep** *(raw Web Audio, ~20 lines)* — context in a click handler, oscillator, gain, `start/stop`. New idea: the graph exists and the gesture rule is real.
2. **Metronome** *(~40 lines)* — lookahead scheduler from lesson 01, BPM control. New idea: the two clocks. Do NOT skip this one; it's the load-bearing rung.
3. **One synth voice** *(~80 lines, still raw)* — osc → filter → gain, ADSR via param automation, played from computer keyboard. New idea: envelopes are automation curves.
4. **Monosynth + 16-step sequencer** *(introduce Tone.js here)* — Transport, `scheduleRepeat`, a step array in plain JS, toggle steps with buttons. New idea: separating pattern data from playback.
5. **Drum machine** — synthesize kick/snare/hat from lesson 02's recipes; velocity per step; swing. New ideas: drum synthesis + groove math.
6. **Add React + Zustand** — port rung 5. The *entire* exercise is the boundary: store as source of truth, engine subscribing, `getState()` in the scheduler, playhead via Draw. This is where most people's architecture goes wrong; go slow.
7. **Polyphony + piano roll** — PolySynth, note objects `{pitch, start, length, velocity}`, pointer-event editing. New ideas: voice management + serious interactive UI.
8. **Mixer, FX, meters** — channels, sends-or-inserts, rAF meters, master bus with limiter. New idea: gain staging (why the master needs a limiter when 8 tracks sum).
9. **Persistence + export** — JSON save/load, undo/redo, WAV via OfflineAudioContext, MIDI export. New ideas: lessons 05 and 07.
10. **Your groovebox** — patterns, chaining, probability, generators. At this point you're not following a guide; you're making product decisions.

Rungs 1–5 ≈ a weekend each. Rung 6 deserves a full week of care. If you do nothing else, do 2, 5, and 6 — they carry the highest insight-per-hour.

## Resources actually worth the time

**The two-clocks article (read first, it's short):**
- Chris Wilson, *"A Tale of Two Clocks"* — web.dev/articles/audio-scheduling. The single most important article in web audio.

**Web Audio API:**
- MDN Web Audio API guide + per-node reference — the canonical docs; excellent.
- *Web Audio API* by Boris Smus (O'Reilly, free online) — dated but the concepts chapter holds up.

**Tone.js:**
- tonejs.github.io/docs — API reference; read `Transport`, `Synth`, `Envelope`, `Signal` pages fully.
- The Tone.js examples page — small, hackable demos of nearly every class.

**Synthesis (the musical knowledge):**
- *SOS "Synth Secrets"* — Sound On Sound's legendary 60-part series (free online). The deepest plain-language synthesis resource in existence; the first ~12 parts cover everything lesson 02 summarized.
- Ableton's *Learning Synths* (learningsynths.ableton.com) — interactive, in-browser, genuinely fun; do it in an afternoon.
- Syntorial — paid ear-training for synth programming; worth it if you want patch-design skill specifically.

**DSP, when you're ready to go deeper:**
- *The Scientist and Engineer's Guide to DSP* (dspguide.com, free) — the classic gentle-but-real DSP text.
- musicdsp.org — grab-bag of practical algorithms (filters, soft clippers, envelope followers).

**Reference implementations to read:**
- This repo, in the order the overview suggests.
- `Tone.js` source — surprisingly readable; reading `Clock`/`Transport` after lesson 01 is enlightening.
- Look at open-source steps sequencers/DAWs for UI ideas: e.g. Signal (signal.vercel.app) for piano-roll UX.

**Timing/music theory for programmers:**
- Ethan Hein's blog (grooves, why swing works musically).
- The Elektron & Novation Circuit manuals — seriously: they're compact design documents for exactly this category of instrument, and this app borrows their idioms (pattern chains, probability, polymeter).

## How to study this repo specifically

1. Read `types.ts` until you could redraw it from memory (15 min).
2. Trace one full journey, with the debugger: click a step cell → store action → `sync()` → …nothing in audio! Then press play and watch `onStep` *pull* that step. That pull-vs-push moment is the architecture.
3. Trace a knob drag the same way: `Knob.onPointerMove` → `setSynth` → subscribe → `applyParams` → `.value` write.
4. Do the per-lesson exercises (each lesson file ends with one; the ratchet exercise in 04 is the best single test of understanding).
5. Then close the repo and climb the ladder from rung 4 without looking. Struggle is the curriculum.
