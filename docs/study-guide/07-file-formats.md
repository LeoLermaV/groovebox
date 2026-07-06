# 07 — File Formats: WAV and MIDI by Hand

Both exporters in this repo are dependency-free byte writers. Formats from 1991 have a pedagogical superpower: they're small enough to understand *completely*, and doing one by hand permanently demystifies "binary file format".

## WAV (`src/audio/render.ts`)

A WAV file is a 44-byte header followed by raw sample data. That's genuinely all (`encodeWav`, line 5):

```
"RIFF" <fileSize-8> "WAVE"
"fmt " 16  format=1(PCM)  channels=2  sampleRate=44100
        byteRate=SR*ch*2  blockAlign=ch*2  bitsPerSample=16
"data" <byteCount> <samples...>
```

Two real ideas live in the sample loop:

- **Float → int16**: audio lives in float −1..1; PCM16 wants −32768..32767. So clamp (hard-clip anything out of range) then scale: `s < 0 ? s * 0x8000 : s * 0x7fff` (the asymmetry because two's complement has one more negative value).
- **Interleaving**: stereo PCM is `L R L R…` frame by frame, not two blocks.

Everything is written into an `ArrayBuffer` via `DataView` with **little-endian** flags (`true` args) — RIFF is an Intel-era format.

### The rendering half

`renderPatternToWav` (line 42) is lesson 01's OfflineAudioContext put to work, and the payoff of context-agnostic chain classes:

```
Tone.Offline(async ({ transport }) => {
  build MasterChain + TrackChains   // same classes as live!
  await every reverb's IR           // .ready — or the render is dry
  pre-schedule every note of N loops at exact times
  transport.start(0)
}, duration, 2, 44100)
```

Note the contrast with live playback: offline, *pre-scheduling everything* is correct (nothing can change mid-render), where live it was the tempting-but-wrong design (lesson 04). Duration includes +1.5s tail so reverbs/delays don't get guillotined.

## Standard MIDI File (`src/lib/midiExport.ts`)

MIDI is not audio — it's *instructions* ("note 36 on, velocity 100"). An SMF is a header chunk + track chunks of **delta-timed events**.

The three concepts that make SMF click:

1. **Ticks, not seconds.** Time is in ticks per quarter note (this file: TPQ=96, so a 16th step = 24 ticks). Tempo is a separate meta event (`FF 51 03` + microseconds-per-quarter — see the calc from BPM in `exportMidi`, line 46). Change the tempo event and the whole file plays faster: timing and rhythm are decoupled, exactly like the app's own step grid vs BPM.
2. **Delta times + VLQ.** Each event stores the tick *gap* since the previous event, encoded as a **variable-length quantity** (`vlq()`, line 7): 7 bits per byte, high bit = "more bytes follow". Small numbers (the common case) cost 1 byte. Same trick as protobuf varints — 1991 called, it already had your encoding. Events must be time-sorted before encoding (see `trackChunk`) since deltas can't be negative.
3. **Status bytes.** `0x9c` = note-on (`0x90`) on channel `c`; note-off is `0x80|c` (or note-on with velocity 0). Channel 10 (index 9) is drums by GM convention — the exporter maps the 8 drum lanes to GM notes (36 kick, 38 snare, 42/46 hats…, `GM_LANE_NOTES`) so the file drops into any DAW with sensible sounds.

Each app track becomes an SMF track: name meta event, then note-on/off pairs from the pattern (drum steps get a fixed short gate; melodic notes use their real length in ticks).

## Reusable lessons

- `DataView` + a little-endian discipline handles any binary format; `Uint8Array` + array building handles byte-stream formats. No library needed below ~500 lines of format.
- Text-ish sanity checks: a valid export starts with `RIFF`/`MThd` — `xxd file | head` is your friend.
- Round-trip tests are the cheap way to validate: export → import into something authoritative (Ableton, QuickTime) → does it look/sound right?

## Exercise

1. Hex-dump an exported WAV (`xxd out.wav | head -5`) and label all 44 header bytes from the table above.
2. Add **MIDI import**: parse header, walk one track's deltas/VLQs, rebuild `NoteEvent[]`. Parsing is the true test of whether you understood the writer.
