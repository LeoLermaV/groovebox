# 04 — The Sequencer: Timing Is Everything

This is the most transferable lesson in the repo: the design of `onStep()` (`src/audio/engine.ts:79`) — one function, called every 16th note, that turns a passive data structure into music.

## The core loop

```
scheduleRepeat(every '16n', (time) => {
  state = store.getState()              // read FRESH state, every tick
  for each track:
    what's on this step?  → maybe trigger it at `time` (+ swing + humanize)
  advance counters, handle pattern boundaries
  Draw.schedule(update playhead UI, time)
})
```

Three design decisions make everything else fall out:

### 1. Pull, don't push

The scheduler *reads* the store every tick (`useStore.getState()` — no React, no subscription) instead of patterns being "loaded into" it. Consequences: edits are audible on the very next step with zero synchronization code; there's no stale copy to invalidate; mute/solo/probability are evaluated at the last possible moment. The store is the single source of truth and the scheduler is just a *cursor* over it.

The rule that makes this safe: **the callback never mutates domain state** — it only reads, triggers audio, and advances its own counters (`stepCounter`, `stepInPattern`, `chainPos` — private engine fields, deliberately *not* in the store because writing to the store 8×/sec would re-render React at audio rate; lesson 05).

### 2. `time` is a gift — pass it on

Every callback receives the *audio-clock* time this step should sound. Every trigger uses it, possibly adjusted:

- **Swing** (`engine.ts`, in `onStep`): delay every odd 16th by `swing * stepDur * 0.5`. That's it — the entire secret of shuffle/groove is "late off-beats". At 50% you approach triplet feel.
- **Humanize**: `time += Math.random() * humanize * 0.02` — up to 20ms of *forward* jitter (never backward: scheduling in the past clamps and clicks). Real drummers are inconsistent; 5–10ms of noise reads as "human", not "sloppy".
- **Velocity** scales loudness per hit; **probability** (`Math.random() >= p → skip`) makes patterns evolve — 100% of nothing new every bar is what makes loops feel dead.

None of these touch the UI or the data; they're *interpretation* applied at schedule time. Pattern data stays clean and quantized.

### 3. Steps are per-track cursors, not a global grid

Each track pattern has its own `length` (16/32/64) and the scheduler takes `stepInPattern % tp.length` per track. A 16-step bassline against a 64-step lead = free **polymeter** (phase-shifting patterns, very Elektron). The *pattern* boundary (for chaining/looping) is the max of all track lengths.

## Pattern chaining & transport state machine

- `chainOn && chain.length` → the playing pattern comes from `chain[chainPos % chain.length]`, advancing at each pattern boundary. The UI's `currentPattern` follows via a Draw-scheduled store update, so what you *see* flips exactly on the bar.
- **Loop off** → at the boundary, schedule `transport.stop(time + stepDur)` — note even *stopping* is scheduled on the audio clock, so the last step isn't clipped.
- **Count-in**: `stepCounter` effectively starts 16 steps "early"; those ticks play only metronome and return before triggering tracks. Cheap trick, no special state machine.

## The playhead: audio time → screen time

The callback runs ~100ms (lookAhead) *before* the step sounds. Update the UI immediately and the playhead runs visibly ahead of the audio. `Tone.getDraw().schedule(() => setPlayStep(n), time)` defers the store write to a rAF at the step's *audible* moment. One store field, 8 tiny `RowPlayhead` components subscribing (`Sequencer.tsx`), positioned with CSS % — React never re-renders the grids (lesson 06).

## Recording: transport ticks → grid position

Live input (keyboard/MIDI) must land on the grid. `recordStep()` (`engine.ts:187`):

```
sixteenths = transport.ticks / (PPQ / 4)   // ticks since start, in 16ths
step = Math.round(sixteenths) - countInSteps
step % trackLength
```

`Math.round` *is* the quantizer — a hit played slightly early rounds onto the step the player meant. Real DAWs keep the raw offset too and quantize non-destructively; this app records straight to the grid (a fine v1 trade-off, and a good exercise to change).

## Things that look tempting and are wrong

- **Scheduling the whole pattern ahead** (e.g. `transport.schedule` for every note of the bar): now edits/mutes don't apply until next bar, and you need cancel/reschedule logic on every edit. The per-step pull loop deletes that entire problem class. (The *offline* renderer in `render.ts` does pre-schedule everything — correct there, because nothing can change mid-render.)
- **Driving audio from rAF**: rAF stops in background tabs; music dies when the user switches tabs.
- **`playStep` in React state driving note triggers**: UI framework latency (ms, variable) becomes musical timing. The audio path must never wait on React.

## Check yourself

- Why does swing only touch *odd* 16ths, and what happens musically at swing = 1.0?
- Why must humanize jitter be positive-only?
- A user mutes a track exactly as the scheduler is processing that step — worst case, how late is the mute? (One step. Why is that acceptable?)

## Exercise

Add **ratchets** (per-step retrigger count, à la Elektron): a step with ratchet 3 fires three triggers spaced `stepDur/3` apart, all derived from the same `time`. It touches the types, the store, one cell-editing UI mode, and four lines of `onStep` — a perfect tour of the whole pipeline.
