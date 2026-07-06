# 02 — Synthesis Basics

This is the domain-knowledge lesson. None of it is browser-specific — it's the same theory behind a Moog, a VST, or `chains.ts`. Once you have this vocabulary, "build a synthesizer" decomposes into a parts list.

## The subtractive synth archetype

Ninety percent of synths you'll ever meet are this diagram:

```
OSC(s) ──mix──▶ FILTER ──▶ AMP ──▶ out
                  ▲          ▲
             filter env   amp env
                  ▲          
                 LFO (→ pitch / filter / amp / pan)
```

Rich waveform in, sculpt with a filter, shape loudness over time. "Subtractive" because you start harmonically rich and carve away. Map it directly onto `TrackChain` (`src/audio/chains.ts:144`): layers (oscs) → `filter` → `tremGain` (LFO amp target) → FX → channel.

## Oscillators

A waveform's timbre is its harmonic recipe (Fourier: any periodic wave = sum of sine harmonics):

| Wave | Harmonics | Sounds like |
|------|-----------|-------------|
| Sine | fundamental only | pure, sub-bass, flutes |
| Triangle | odd, falling fast (1/n²) | soft, mellow, recorder-ish |
| Square | odd, falling slow (1/n) | hollow, woody, chiptune |
| Saw | **all**, falling slow | bright, brassy, the classic synth buzz |
| Noise | all frequencies, no pitch | hats, snares, wind, risers |

Tricks built on top (all in this app):

- **Detune** (cents; 100¢ = 1 semitone): two oscs a few cents apart *beat* against each other — instant width and movement. `osc2.detune` in the synth params.
- **Unison**: N copies of one osc, spread across detune (and stereo). Tone's `fat` oscillator types do this; see `oscillatorConfig` (`chains.ts:14`) mapping `unison`/`spread` → `fatsawtooth` etc. The "supersaw" of trance/EDM fame.
- **Octave layering**: osc2 at ±1 octave thickens without chorusing.

## Envelopes (ADSR)

An envelope is a control signal triggered per note: **A**ttack (0→peak), **D**ecay (peak→sustain), **S**ustain (level held while key down — a *level*, not a time), **R**elease (→0 after key up).

- Amp envelope = the note's loudness contour. Fast A + zero S = pluck; slow A + long R = pad. Compare the `Pluck` and `Glass Pad` presets in `src/lib/presets.ts` — the difference is *mostly* envelopes.
- Envelopes can drive anything. The **filter envelope** sweeps cutoff per note — that "eeeow" attack of an acid bass is a fast-decay filter envelope with high `envAmount` (see the `Acid Bass` preset: cutoff 300Hz, envAmount 2.6 octaves, decay 0.22s).

## Filters

A filter attenuates frequencies around a **cutoff**:

- **Low-pass (LP)**: highs removed — the workhorse; closing it = "darker/muffled".
- **High-pass (HP)**: lows removed — thins things out.
- **Band-pass (BP)**: only a band survives — nasal, telephone-y, great for noise FX.
- **Resonance (Q)**: a boost right at the cutoff. Moderate = presence; high = whistling, self-oscillating squelch (acid!).

Musical detail worth knowing: cutoff is perceived logarithmically, so UIs sweep it exponentially — that's the `log` flag on the cutoff `Knob` in `SynthEditor.tsx`, and why the filter envelope in Tone works in **octaves** (`envAmount`) rather than linear Hz.

**Paraphonic caveat in this app:** a true polysynth has one filter *per voice*. Here there's one filter per *track*, retriggered on every note (`chains.ts:171` FrequencyEnvelope + `triggerNote`). Cheaper, and exactly how many hardware grooveboxes behave — but play overlapping notes and you'll hear the filter env restart for all of them. A deliberate trade-off worth understanding.

## LFO (Low-Frequency Oscillator)

Same oscillator idea, but sub-audio rate (0.05–20Hz) used as a *modulator*:

- → filter cutoff: wah / dubstep wobble
- → amplitude: tremolo
- → pan: auto-pan movement
- → pitch: vibrato (not wired in this app — good exercise)

Implementation is pure Web Audio: `lfo.connect(filter.frequency)` and the signal sums into the param (see `applyLfo`, `chains.ts`, and lesson 01 on AudioParams).

## Glide / portamento

Pitch slides from the previous note to the new one over `glide` seconds instead of jumping. Only coherent when one note follows another — i.e. mono. That's why `buildLayer` (`chains.ts:21`) switches to a single mono `Tone.Synth` when glide > 0. The 303 acid sound is saw + LP filter + high Q + filter env + *glide on overlapping notes*.

## The FX chain

Order matters (each stage feeds the next). This app: **distortion → bitcrusher → chorus → delay → reverb** — distortion early (it generates harmonics for later stages to smear), time-based FX last.

- **Distortion**: waveshaping — clip the signal, add harmonics. Aggression knob.
- **Bitcrusher**: quantize sample values to N bits — digital grit, lo-fi.
- **Chorus**: short modulated delays mixed in — "several players slightly apart" width.
- **Delay**: echo with **feedback** (echo of the echo). Musical delays sync to tempo — 0.375s at 124BPM ≈ dotted 8th, which is why presets use values like 0.25/0.375.
- **Reverb**: thousands of echoes = a room. Parameters: decay time + wet mix. Implemented by convolving with an impulse response (why `Tone.Reverb` generates an IR asynchronously — see `ready` in `chains.ts`).

All five stay in the graph permanently with `wet = 0` when "off" — bypass by mix, not by rewiring (rewiring mid-playback clicks; see lesson 03).

## Drum synthesis (no samples!)

Every drum in `buildDrumKit` (`chains.ts:57`) is synthesized from the same three tricks:

- **Kick** = sine/membrane with a fast **pitch envelope** (starts ~4kHz-ish click, drops to ~50Hz in tens of ms) + amp decay. Tone's `MembraneSynth` packages this: `pitchDecay`, `octaves`.
- **Snare** = noise burst (high-passed) + a short tonal "body" layered under it. Two sources, one hit — see the snare voice combining `NoiseSynth` + small `MembraneSynth`.
- **Hats/clap** = filtered noise with different envelopes: closed hat = very short + high HP; open hat = same but longer decay; clap = band-passed noise with a slightly slower attack.
- **Metallic perc** = many detuned square/FM partials (`MetalSynth`: harmonicity, modulationIndex, resonance).

Rule of thumb: **percussion = noise or pitch-swept tone, shaped by an envelope, through a filter.** Once you believe that, drum design is play, not mystery.

## Check yourself

- Why does a saw make a better "brass" starting point than a sine?
- What's the audible difference between detune 7¢ and detune 700¢?
- Why does the filter envelope need an amount in *octaves* rather than Hz to feel consistent across low and high cutoffs?

## Exercise

Open the app's Synth tab on an Init patch and build, by ear, without presets: (1) a pluck, (2) a hoover-ish lead, (3) an acid bass. Then check your settings against `presets.ts`. Building the intuition knob-by-knob is the entire point of this lesson.
