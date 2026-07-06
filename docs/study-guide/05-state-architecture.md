# 05 — State Architecture: React on One Side, Audio on the Other

The hardest architectural problem in this app isn't audio or React — it's the *boundary* between them. Two worlds with incompatible rules share one data model:

| | React world | Audio world |
|---|---|---|
| cadence | renders when it feels like it | hard real-time |
| data | immutable snapshots | live mutable node graph |
| failure mode | dropped frame | audible glitch |

## The store (`src/state/store.ts`)

One Zustand store, three kinds of state:

1. **`project`** — the document. Everything saved/loaded/undoable: tracks, patterns, synth params, master FX, BPM… Treated as **immutable**: every mutation builds new objects along the changed path (`mutTrackPattern`, line 158, is the helper that rewrites one track-pattern inside one pattern immutably).
2. **UI state** — `selectedTrackId`, `editMode`, `bottomTab`, clipboard… Not saved, not undoable.
3. **Playback mirrors** — `isPlaying`, `playStep`. *Written by the engine*, read by the UI. The engine's real counters live as private fields in `engine.ts`; the store only gets what the UI needs to draw.

Why Zustand over Redux/Context: `useStore.getState()` and `useStore.subscribe()` work **outside React** with zero ceremony — the audio engine is a first-class citizen of the store without being a component. Selector-based subscriptions also give fine-grained re-renders for free.

## The sync bridge (store → audio)

React components never touch Tone. They write to the store; the engine listens:

```ts
useStore.subscribe((s, prev) => {
  if (s.project !== prev.project) this.sync(s.project, prev.project)
})
```

`sync()` (`engine.ts`) then diffs **by identity**, which immutability makes O(1):

- `project.tracks !== prev.tracks`? Find which track object changed (`before !== t`) and call `chain.applyParams(t)` on that one only.
- Track id set changed (project load)? Dispose all chains, rebuild.
- `project.master !== prev.master`? `master.apply()`.

And `applyParams` itself does the second-level split from lesson 03: structural key changed → rebuild source nodes; otherwise cheap `.value` sets. Net effect: dragging a cutoff knob at 60Hz costs a few dozen param writes, no allocation, no graph surgery.

This is the same *"render is a function of state"* idea React taught you — except the "DOM" here is an audio graph, and `sync` is the reconciler you write by hand.

## Undo/redo: snapshots beat deltas

`past: Project[]` / `future: Project[]`, `structuredClone` of the whole project on each undoable action (`snapshot()`, line 153; capped at 100). Command-pattern deltas would use less memory but demand an inverse for every action — with immutable state and documents this size (tens of KB), snapshots are the right trade: undo is trivially correct forever, at the cost of RAM you have.

The subtle part is **gesture-scoped commits**: a knob drag fires ~60 updates/sec, and 200 undo entries per tweak would be useless. So continuous controls call `beginGesture()` (one snapshot) on pointer-down, then update with `withCommit = false` for the rest of the drag. One drag = one undo step. Look at any `Knob`'s `onStart` prop in `SynthEditor.tsx`. Discrete actions (toggle a step) snapshot per action.

Also note what undo *restores*: `project` only. Pressing ⌘Z never yanks the playhead or your selected track — separating document from UI state is what makes that natural.

## Autosave & persistence

`main.tsx` subscribes to the store, debounces 1s, writes `JSON.stringify(project)` to localStorage; the store initializer tries `loadAutosave()` before falling back to `createDefaultProject()` (`store.ts:27`). Because the project is already plain JSON-able data (no class instances, no functions, no Tone nodes!), save/load/export is `JSON.stringify` — this is a *huge* payoff of keeping the document pure data and building audio objects from it, rather than the OO temptation of `track.play()`.

Versioning: `version: 1` in the document plus a sanity check on load. Cheap now, priceless the first time you change the schema.

## Recap of the golden rules

1. The document is pure, immutable, serializable data. Audio nodes are *derived* from it, never stored in it.
2. Audio reads state via `getState()` (pull, in the scheduler) and reacts to changes via `subscribe` + identity diff (push, for knobs). Nothing audio-critical ever flows *through* React.
3. The engine writes back only cheap UI mirrors, timed via `Draw`.
4. Undo = snapshot of the document; gestures collapse to one snapshot.

## Exercise

Add a **"revert to autosave" button** end-to-end: read localStorage, validate, `setProject()`. Then explain (to a rubber duck) why the audio keeps playing seamlessly through the swap if the track ids happen to match, and rebuilds otherwise — if you can narrate `sync()`'s behavior for both cases, you've got this whole lesson.
