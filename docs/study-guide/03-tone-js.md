# 03 — Tone.js: What It Buys You

You *could* build this app on the raw API (lesson 01 tells you how it'd work). Tone.js exists because five problems recur in every music app, and it solves them well. Knowing the mapping keeps Tone from feeling magical.

## The five problems Tone solves

1. **Musical time.** Raw API speaks seconds; music speaks bars/beats/subdivisions that stretch with tempo. Tone accepts `'16n'`, `'4n.'`, `'1m'`, `'+0.05'` anywhere a time is expected, resolved against the Transport's BPM.
2. **A production lookahead scheduler.** `Tone.getTransport()` is the two-clock pattern (lesson 01) with a Worker-based tick so background-tab throttling doesn't kill it, plus start/stop/position/BPM automation, `scheduleRepeat`, `scheduleOnce`.
3. **Voice management.** A raw oscillator dies after `stop()`. `Tone.Synth` recreates sources per note behind a stable facade; `Tone.PolySynth` pools N voices, steals the oldest when full, and routes `triggerAttack('C4')`/`triggerRelease('C4')` to the right voice.
4. **Prebuilt DSP.** Instruments (`MembraneSynth`, `NoiseSynth`, `MetalSynth`…) and effects (`Chorus`, `FeedbackDelay`, `Reverb`, `BitCrusher`, `Distortion`…) with a uniform `wet` crossfade, plus utility nodes (`Channel`, `Meter`, `Analyser`, `EQ3`, `Compressor`, `Limiter`).
5. **Signals.** `Tone.Signal`/`LFO`/`Envelope` wrap the "connect a node to an AudioParam" trick (lesson 01) into composable, schedulable control sources.

## The cast used in this repo

| Tone class | Used for | Where |
|---|---|---|
| `getTransport()` | clock, BPM, `scheduleRepeat('16n')` | `engine.ts:50` |
| `PolySynth(Synth)` | melodic tracks (fat osc = unison) | `chains.ts:21 buildLayer` |
| `Synth` (mono) | glide mode | same, `glide > 0` branch |
| `NoiseSynth` | noise osc layer, hats/snare/clap | `buildLayer`, `buildDrumKit` |
| `MembraneSynth` / `MetalSynth` | kick/tom/snare-body, perc/FX | `chains.ts:57` |
| `Filter` + `FrequencyEnvelope` + `LFO` | the paraphonic filter section | `chains.ts:168–180` |
| `Distortion, BitCrusher, Chorus, FeedbackDelay, Reverb` | per-track FX chain | `TrackChain` ctor |
| `Channel` | volume/pan/**mute/solo** (solo is global-aware!) | `TrackChain` |
| `Meter`, `Analyser('waveform'/'fft')` | meters, scope, spectrum | `TrackChain`, `MasterChain` |
| `EQ3, Compressor, Limiter, Volume` | master bus | `MasterChain` |
| `getDraw()` | audio-time → visual-frame bridge | `engine.ts onStep` |
| `Offline` | WAV export rendering | `render.ts:42` |

Worth reading once each in the [Tone docs](https://tonejs.github.io/docs/) — they're short.

## Idioms and traps (each one cost somebody an afternoon)

- **`Tone.start()` in a gesture** — and, per this repo's war story, prefer creating the context in the gesture too (`engine.ts:31`, lesson 08).
- **Every trigger takes a time argument. Use it.** Inside a Transport callback, `triggerAttackRelease(note, dur)` *without* `time` plays "now" = late and jittery. The `time` parameter is the whole point of the scheduler. Grep `onStep` — every trigger passes `time` (or a swung/humanized offset from it).
- **Some nodes must be `.start()`ed**: `LFO`, `Chorus` have internal oscillators (see the ctor in `TrackChain`). Forgetting = silent LFO, dry chorus, no error.
- **`Reverb` is async** — it renders its impulse response offline; `await reverb.ready` before *offline* rendering or the render captures a dry reverb (`render.ts` awaits all chains). Live, you just don't hear reverb for ~100ms at startup, which nobody notices.
- **Bypass with `wet = 0`, don't disconnect.** Rewiring the graph mid-playback clicks and complicates code. The whole FX chain is permanent; toggles only move `wet` (see `applyParams`, `chains.ts:222`).
- **`set()` vs constructing.** Continuous param changes go through `.value`/`.set()` in place. But *structural* changes (osc type, unison count, mono/poly) need node rebuilds — hence `structuralKey` (`chains.ts:134`): a JSON key of the structural params; if it changes, tear down and rebuild the sources, otherwise cheap in-place sets. This split is the difference between a synth you can tweak live and one that clicks/leaks nodes.
- **`PolySynth` facade limits**: no top-level detune *signal* (so no pitch LFO without per-voice work), portamento meaningless across pooled voices (hence the mono-when-glide design).
- **Draw for visuals**: `Tone.getDraw().schedule(cb, time)` runs `cb` on a rAF near audio-time `time` — how the playhead lands visually on the beat instead of `lookAhead` early. Never `setState` directly from a transport callback's timing.

## Cost/benefit honesty

Tone adds ~150KB gzipped and a layer of indirection when debugging ("is this my bug or Tone's context wrapper?" — lesson 08 was exactly this). For a groovebox it's clearly worth it. For "play one sample on click", it isn't. And when Tone's abstraction runs out (custom DSP), the escape hatches are `context.rawContext` and AudioWorklets.

## Exercise

Rebuild the 40-line metronome from lesson 01 in Tone: `getTransport().scheduleRepeat(cb, '4n')` + a `Tone.Synth`. Add a BPM slider (`transport.bpm.value`) and swing (delay every second beat by a fraction of `Tone.Time('8n')`). Compare line count and clarity against your raw version — that delta is what you're paying Tone to provide.
