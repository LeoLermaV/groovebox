# 01 — Web Audio Fundamentals

The Web Audio API is not "an API for playing sounds". It's a **signal-processing graph** you assemble at runtime, executed on a dedicated high-priority audio thread. Once you internalize the graph + the clock, everything else is detail.

## Digital audio in three sentences

Sound is a pressure wave; digital audio samples its amplitude as a float (−1..1) many times per second — 44,100 Hz in this app. The browser's audio thread asks your graph for samples in blocks of 128 ("render quantum") and hands them to the OS. If a block isn't ready in time you get a glitch — which is why *nothing* on the main thread is ever allowed to produce samples directly.

## The graph

```
AudioContext
  ├─ source nodes      (OscillatorNode, AudioBufferSourceNode, noise…)
  ├─ processing nodes  (GainNode, BiquadFilterNode, ConvolverNode, DelayNode…)
  └─ ctx.destination   (the speakers)
```

You `connect()` nodes into a DAG. Fan-out (one node → several) and fan-in (several → one, which sums signals) are both legal and used constantly. In this repo the whole picture is:

```
per track:  synth layers → filter → tremolo gain → distortion → bitcrusher
            → chorus → delay → reverb → Channel(vol/pan/mute/solo) → meter tap
            → master input
master:     input → EQ3 → Compressor → Limiter → Volume → meter/scope/fft taps
            → Destination
```

Built in `src/audio/chains.ts` — `TrackChain` (line 144) and `MasterChain` (near the bottom). Read it side-by-side with this diagram.

Key detail: source nodes like oscillators are **fire-and-forget** — cheap to create, started with `osc.start(time)`, dead after `stop()`. Long-lived synths (Tone's) hide the churn behind a persistent facade.

## AudioParam — the most important class you've never met

Nearly every knob on a node (`gain.gain`, `filter.frequency`, `osc.detune`) is an `AudioParam`, and it's much more than a number:

- **Scheduled automation:** `param.setValueAtTime(v, t)`, `linearRampToValueAtTime`, `exponentialRampToValueAtTime`, `setTargetAtTime` — all sample-accurate, all executed by the audio thread. Envelopes are literally just automation curves on a gain param.
- **Signal inputs:** you can `node.connect(someParam)` — the node's *output signal* is then **summed** with the param's value, per sample. This is how LFOs work: `chains.ts` connects an LFO to `filter.frequency` (see `applyLfo`, line ~270). Modulation isn't a special feature; it's just wiring.
- Both at once: the filter cutoff in this app = envelope signal (FrequencyEnvelope) + LFO signal + param value (set to 0 so it doesn't double-count).

If you only study one raw-API concept deeply, make it this one.

## A tale of two clocks

The trap every beginner hits: `setInterval(playNote, 125)` drifts and jitters by tens of milliseconds — audibly bad, since ears detect timing errors under 10ms.

- `ctx.currentTime` — the **audio clock**. Rock solid, sample-accurate, but you can't run code on it.
- `performance.now()` / timers — the **JS clock**. You can run code, but with jitter.

The canonical solution (Chris Wilson's "A Tale of Two Clocks"): run a sloppy JS timer *frequently*, and each tick, schedule any events that fall in the next ~100ms window **on the audio clock**:

```
every 25ms (sloppy):
  while (nextNoteTime < ctx.currentTime + 0.1):
    osc.start(nextNoteTime)          // exact
    nextNoteTime += secondsPerBeat
```

Jitter now only affects *when scheduling happens*, never *when sound happens*. Tone.js's Transport is a production-grade version of this loop (with the timer in a Worker so background tabs don't throttle it). That's what `scheduleRepeat` in `engine.ts:50` is riding on — every callback receives a *future* `time` argument, and every `triggerAttackRelease(..., time)` uses it. Lesson 04 builds on this.

## The autoplay policy (and a war story)

Browsers refuse to let a context produce sound before a user gesture: contexts start `suspended` and need `resume()` (Tone: `Tone.start()`) from inside a click/keydown handler.

The subtle version that bit this very repo: a context *created at page load* and resumed later can — on some Chrome/macOS combos — end up **rendering silently**: `state === 'running'`, analysers show a perfect waveform, and the speakers get nothing. Fix: create the `AudioContext` itself inside the first gesture (`engine.ts:31`). Full debugging story in lesson 08.

## OfflineAudioContext

Same graph API, but no speakers and no real-time constraint: `ctx.startRendering()` crunches the whole duration as fast as the CPU allows and returns an `AudioBuffer`. That's how WAV export works (`src/audio/render.ts:42`) — the identical `TrackChain`/`MasterChain` classes are instantiated against an offline context via `Tone.Offline`. One codebase, two contexts. This is *why* chains.ts never touches globals like the store.

## AudioWorklet (know it exists)

Custom per-sample DSP in JS/WASM, running on the audio thread (`BitCrusher` in Tone uses one). You write a `process(inputs, outputs)` class; the main thread talks to it via a message port and worklet AudioParams. You won't need to write one until you want an effect no built-in node can express.

## Check yourself

- Why does connecting two nodes to the same input not need a "mixer" node?
- What's wrong with `gain.gain.value = 0` for stopping a note, versus an automation ramp? (Hint: clicks — discontinuities are broadband noise.)
- If the main thread freezes for 300ms, why does a well-written sequencer keep playing flawlessly — and what's the first thing that *does* go wrong? (Answer: scheduling window runs dry after `lookAhead` is exhausted.)

## Exercise

In a blank page, no libraries: create a context on click, and schedule a 2-bar metronome (880Hz downbeat, 440Hz others) at 120 BPM using the lookahead pattern with `setInterval(25ms)` + `osc.start(t)`. Then deliberately break it — schedule with `setTimeout` alone — and *listen* to the difference. This 40-line exercise teaches you more than any article.
