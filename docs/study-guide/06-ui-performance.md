# 06 — UI Performance: 60fps Next to an Audio Thread

The UI has three jobs that fight each other: re-render on state changes (React's model), animate continuously (meters, scope, playhead), and never hog the main thread (the scheduler shares it). The resolution is a strict two-lane system.

## Lane 1: React for *state*, Lane 2: rAF + direct writes for *motion*

**If it changes because the user edited something → React. If it changes because time is passing → requestAnimationFrame writing styles/canvas directly, no setState.**

Continuous visuals in this app and how they bypass React:

- **Meters** (`MixerView.tsx:7`): each `Meter` runs its own rAF loop calling `engine.getTrackMeter(id)` and writing `el.style.height` on a ref. Zero re-renders at 60fps. A `setState`-per-frame version would reconcile the entire mixer 60×/sec for a bar height.
- **Oscilloscope/spectrum** (`Visualizers.tsx:4` `useCanvas`): rAF → `analyser.getValue()` → canvas 2D draw. Also handles devicePixelRatio (crisp on retina) and cleans up via the effect's return — leaking rAF loops on unmount is the classic bug here.
- **Playhead**: the *step index* does go through the store (it's discrete, 8 writes/sec at 124BPM — fine), but it's isolated in tiny `RowPlayhead` components (`Sequencer.tsx`) positioned via CSS `%`. The 8×64 step grids are memoized (`memo(StepCells)`) and don't re-render on playhead moves. Subscribing the whole grid to `playStep` would reconcile ~512 cells 8×/sec.

## Zustand selectors are your `memo`

`useStore((s) => s.playStep)` re-renders only on that slice. The discipline is *narrow selectors* everywhere: a track row subscribes to its own `TrackPattern` object; since updates are immutable-by-path (lesson 05), unrelated edits keep the same object identity → no re-render. The state shape and the render performance are the same design decision.

## Drag interactions without jank

`controls.tsx` (Knob/Fader) and the grid cells all use the same pointer pattern:

```
onPointerDown: setPointerCapture(e.pointerId)   // events keep coming, even off-element
               record start position + start value
onPointerMove: value = startValue + f(clientY - startY)   // absolute delta, no accumulation
```

Details that matter:

- **Pointer capture** kills the "drag died when the cursor left the knob" bug, and no document-level listener bookkeeping.
- **Delta from gesture start** (not incremental per-move) means no drift and easy modifier behavior (`shiftKey` → scale delta = fine adjust).
- **Vertical drag for knobs** is the DAW convention — circular drag math feels worse than it sounds.
- `touch-none` (CSS `touch-action: none`) or the browser will hijack the gesture for scrolling.
- Each move writes to the store *uncommitted* (lesson 05's gesture rule) → engine syncs a couple of param values. Full loop cost per move: one shallow store update, one identity diff, a few `.value` writes, one component re-render.

## Rendering big grids cheaply

The step grids are plain divs on CSS Grid (`repeat(64, minmax(0,1fr))`) — at 8×64 = 512 cells that's fine *if re-renders are contained* (memo + narrow selectors, above). The piano roll goes further: notes are absolutely-positioned divs over a background made of **CSS repeating-gradients** (one element paints the entire step/beat grid — `PianoRoll.tsx`, the `backgroundImage` on the note area) instead of 73×64 cell divs. DOM was chosen over canvas deliberately: free hit-testing, cursors, and accessibility for interactive elements. Canvas becomes the right answer roughly when *interactive* element count hits the thousands.

Framer Motion is used only for discrete transitions (tab panel fades in `App.tsx`) — never for continuous, timing-coupled motion like the playhead; that stays on the audio-clock-driven path (`Draw`, lesson 04).

## The budget mindset

16.6ms per frame, shared with the audio scheduler's tick. The recurring sins that blow it: layout thrash (interleaving style writes with `getBoundingClientRect` — batch reads before writes in rAF loops), `setState` per animation frame, unmemoized grids re-rendering on unrelated ticks, and rAF loops that outlive their component. Audit with DevTools Performance while playing + dragging a knob: main-thread flame chart should be mostly idle between ticks.

## Exercise

Open DevTools Performance, record 5s of playback with the Mixer visible. Find (1) the scheduler ticks, (2) the rAF meter work, (3) the React commits from `playStep`. Then deliberately break it — subscribe `Sequencer` to `playStep` directly — and measure the difference. Nothing teaches render cost like seeing it.
