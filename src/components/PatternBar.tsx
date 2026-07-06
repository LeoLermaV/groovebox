import { useStore } from '../state/store'
import { Toggle } from './controls'

function patternHasContent(patternIdx: number): boolean {
  const { project } = useStore.getState()
  const p = project.patterns[patternIdx]
  return project.tracks.some((t) => {
    const tp = p.tracks[t.id]
    if (!tp) return false
    return tp.notes.length > 0 || tp.drums.some((row) => row.some((s) => s.on))
  })
}

export default function PatternBar() {
  const currentPattern = useStore((s) => s.currentPattern)
  const patterns = useStore((s) => s.project.patterns)
  const chain = useStore((s) => s.project.chain)
  const chainOn = useStore((s) => s.project.chainOn)
  const clipboard = useStore((s) => s.clipboard)
  const st = useStore.getState()

  return (
    <div className="flex items-center gap-2 border-b border-[#1d1d24] bg-panel px-3 py-1.5">
      <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-dim">Pattern</span>
      <div className="flex gap-1">
        {patterns.map((p, i) => {
          const active = i === currentPattern
          const filled = patternHasContent(i)
          return (
            <button
              key={p.id}
              onClick={() => (chainOn ? st.appendChain(i) : st.selectPattern(i))}
              className={`relative h-7 w-9 rounded-md border text-[11px] font-bold transition-colors ${
                active
                  ? 'border-transparent bg-cyan text-black neon-cyan'
                  : 'border-[#33333f] text-dim hover:border-cyan/50 hover:text-txt'
              }`}
              title={chainOn ? `Add P${i + 1} to chain` : `Select pattern ${i + 1}`}
            >
              {i + 1}
              {filled && !active && (
                <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-green" />
              )}
            </button>
          )
        })}
      </div>

      <div className="mx-1 h-6 w-px bg-[#26262e]" />

      <div className="flex gap-1">
        <button onClick={() => st.copyPattern()} className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-txt">
          Copy
        </button>
        <button
          onClick={() => st.pastePattern()}
          disabled={!clipboard}
          className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-txt disabled:opacity-30"
        >
          Paste
        </button>
        <button onClick={() => st.duplicatePattern()} className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-txt" title="Duplicate into next pattern slot">
          Dup
        </button>
        <button onClick={() => st.clearPattern()} className="rounded-md border border-[#33333f] px-2 py-1 text-[10px] uppercase tracking-wider text-dim hover:text-[#ff4d4d]">
          Clear
        </button>
      </div>

      <div className="mx-1 h-6 w-px bg-[#26262e]" />

      <Toggle on={chainOn} onClick={() => st.toggleChainOn()} label="Chain" color="#ff9f1c" title="Chain mode: click patterns to build a chain, played in order" />
      {chain.length > 0 && (
        <>
          <div className="flex items-center gap-0.5 font-num text-[11px] text-orange">
            {chain.map((c, i) => (
              <span key={i}>
                {c + 1}
                {i < chain.length - 1 && <span className="text-dim">→</span>}
              </span>
            ))}
          </div>
          <button onClick={() => st.clearChain()} className="rounded border border-[#33333f] px-1.5 py-0.5 text-[9px] uppercase text-dim hover:text-txt">
            ✕
          </button>
        </>
      )}
    </div>
  )
}
