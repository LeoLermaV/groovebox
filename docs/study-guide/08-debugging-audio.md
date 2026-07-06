# 08 — Debugging Audio: A Case Study From This Repo

Audio bugs are nastier than visual bugs: the failure is invisible, often machine-specific, and "it doesn't work" has a dozen distinct causes that all *sound* identical (silent). This lesson turns the real debugging session from this app — "I can't hear anything, mate" — into a reusable method.

## The core technique: binary-search the signal path

A music app is a pipeline:

```
data → scheduler → synth nodes → track chain → master chain → context
     → browser output stream → OS mixer → device → your ears
```

Silence means *some* link is broken. Don't guess — find a way to **observe the middle** of the pipeline and halve the search space each step. Two tools make the middle observable:

- **Meters/analysers as probes.** `Tone.Meter`/`Analyser` taps were built into every chain for the UI — they double as diagnostic instrumentation. If `master.waveform` shows a healthy waveform, everything upstream of it is *proven* working, no matter what your ears say.
- **Injected test tones.** A bare oscillator connected at a chosen point answers "does THIS hop reach the speakers?" independently of all app code.

## The actual session, step by step

**Symptom:** app plays "one thump, then nothing" on the developer's machine. Every automated check passed.

1. **Is the app producing signal?** Headless browser + meters: transport advancing, per-track meters live, master waveform peaking ~0.25 for 10s straight. → Everything through the master chain works. Suspect: below the graph.
2. **Is it the machine?** `afplay` a system sound + `say` from the shell → audible. OS + speakers fine. Suspect: browser ↔ OS.
3. **False lead #1 (instructive!):** a scripted Chrome played the beat "for the user" and they heard nothing — *but Playwright launches Chrome with `--mute-audio` by default.* The test was invalid. Lesson: **know your instrument** — a probe that can't observe isn't evidence. (`ignoreDefaultArgs: ['--mute-audio']` fixes it.)
4. **Decisive clue from the user:** *the exported WAV sounded perfect.* Offline rendering shares every line of synthesis code with live playback — so the entire audio graph is exonerated in one observation. Only the live output stream remained suspect. Cultivate these "one fact eliminates half the hypotheses" observations.
5. **Differential tone injection**, on the app page, beat running:
   - Tone A: fresh `new AudioContext()` → oscillator → destination. **Heard.**
   - Tone B: *Tone.js's context*, raw destination, zero app graph involved. **Silent.**
   - → The broken link is Tone's AudioContext itself, not any node in it.
6. **What differed?** Tone's context is created at *page load* (suspended, resumed on first click). The audible contexts were *created inside the gesture*. Root cause: on this Chrome/macOS combo, a load-time context resumed later gets a **silently dead output stream** — `state: 'running'`, graph rendering (meters!), speakers receiving one buffer then nothing. The "one thump" was the stream dying.
7. **Fix:** create a fresh context inside the first user gesture and hand it to Tone — `Tone.setContext(new AudioContext({ latencyHint: 'interactive' }))`, `src/audio/engine.ts:31` — with a comment explaining *why*, because this line looks deletable to anyone without the story.

## The silent-output triage ladder (reusable)

Work top-down; each step is cheap and eliminates a layer:

1. **OS**: system sound plays? Output device correct (AirPods trap)? Volume/mute?
2. **Browser**: tab muted? Other sites (YouTube) audible? Different browser?
3. **Context**: `ctx.state === 'running'`? Created/resumed within a user gesture? (And remember `running` **does not guarantee output** — this whole case.)
4. **Graph**: meter/analyser at the last node — signal present?
   - Present + silence → output stream / context creation issue (this bug).
   - Absent → walk taps upstream until signal appears; broken hop is just below.
5. **Data/scheduler**: transport advancing? Callbacks firing? Notes actually on the steps? `console.log` in the tick is legitimate here.

Other classics to keep on the mental checklist once the stream is proven alive: an unstarted `LFO`/`Chorus`, a `wet` at 0, a gain at 0/-Inf dB, a filter cutoff at 0Hz, envelope sustain 0 with long notes, scheduling in the past, a disposed node still referenced, sample-rate mismatches, and **NaN poisoning** (one NaN in a param propagates silence downstream forever — check with an analyser: NaN peaks).

## Habits worth stealing

- **Build observability in from day one.** The meters existed for UX; they solved the bug. An audio app without meters is a distributed system without logs.
- **Automate the reproduction, not just the fix check** — the instrumented Playwright scripts sampled context state, transport ticks, and meter values per second; every hypothesis got data, not vibes.
- **Write the war story down where the fix lives** (the comment at `engine.ts:31`) and in your notes. This exact bug *will* be back in some form.

## Exercise

Break the app five ways (one at a time), then fix each using only the triage ladder — no diffing your own change: (1) remove `.start()` from the chorus, (2) set a track channel volume to −Inf, (3) drop the `time` arg from one trigger, (4) `Tone.start()` outside the gesture, (5) set filter cutoff to 0. Notice how each failure *presents* differently through the probes.
