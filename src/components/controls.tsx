import { useCallback, useRef } from 'react'
import { clamp } from '../lib/util'

interface KnobProps {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  onStart?: () => void
  label: string
  format?: (v: number) => string
  log?: boolean
  size?: number
  color?: string
}

export function Knob({ value, min, max, onChange, onStart, label, format, log, size = 40, color = '#00e5ff' }: KnobProps) {
  const state = useRef({ startY: 0, startNorm: 0 })

  const toNorm = useCallback(
    (v: number) => {
      if (log) {
        const lmin = Math.log(Math.max(min, 0.0001))
        return (Math.log(Math.max(v, 0.0001)) - lmin) / (Math.log(max) - lmin)
      }
      return (v - min) / (max - min)
    },
    [min, max, log],
  )
  const fromNorm = useCallback(
    (n: number) => {
      if (log) {
        const lmin = Math.log(Math.max(min, 0.0001))
        return Math.exp(lmin + n * (Math.log(max) - lmin))
      }
      return min + n * (max - min)
    },
    [min, max, log],
  )

  const norm = clamp(toNorm(value), 0, 1)
  const angle = -135 + norm * 270
  const r = size / 2 - 4
  const cx = size / 2
  const cy = size / 2
  const arcPath = (from: number, to: number) => {
    const a0 = ((from - 90) * Math.PI) / 180
    const a1 = ((to - 90) * Math.PI) / 180
    const large = to - from > 180 ? 1 : 0
    return `M ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}`
  }

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    state.current = { startY: e.clientY, startNorm: norm }
    onStart?.()
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (e.buttons !== 1) return
    const dy = state.current.startY - e.clientY
    const fine = e.shiftKey ? 0.25 : 1
    onChange(fromNorm(clamp(state.current.startNorm + (dy / 150) * fine, 0, 1)))
  }

  return (
    <div className="flex flex-col items-center gap-0.5 select-none" style={{ width: size + 14 }}>
      <svg
        width={size}
        height={size}
        className="cursor-ns-resize touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onDoubleClick={() => onChange(fromNorm(0.5))}
      >
        <path d={arcPath(-135, 135)} stroke="#2a2a34" strokeWidth={3} fill="none" strokeLinecap="round" />
        {norm > 0.005 && (
          <path d={arcPath(-135, angle)} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" />
        )}
        <circle cx={cx} cy={cy} r={r - 5} fill="#1c1c24" stroke="#33333f" strokeWidth={1} />
        <line
          x1={cx}
          y1={cy}
          x2={cx + (r - 7) * Math.cos(((angle - 90) * Math.PI) / 180)}
          y2={cy + (r - 7) * Math.sin(((angle - 90) * Math.PI) / 180)}
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </svg>
      <div className="text-[9px] uppercase tracking-wide text-dim leading-none">{label}</div>
      <div className="text-[9px] font-num text-txt/80 leading-none">
        {format ? format(value) : value.toFixed(2)}
      </div>
    </div>
  )
}

interface FaderProps {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  onStart?: () => void
  height?: number
  color?: string
}

export function Fader({ value, min, max, onChange, onStart, height = 120, color = '#00ff9f' }: FaderProps) {
  const ref = useRef<HTMLDivElement>(null)

  const setFromY = (clientY: number) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const n = clamp(1 - (clientY - rect.top) / rect.height, 0, 1)
    onChange(min + n * (max - min))
  }

  const norm = clamp((value - min) / (max - min), 0, 1)

  return (
    <div
      ref={ref}
      className="relative w-8 cursor-ns-resize touch-none"
      style={{ height }}
      onPointerDown={(e) => {
        e.preventDefault()
        ;(e.target as Element).setPointerCapture(e.pointerId)
        onStart?.()
        setFromY(e.clientY)
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1) setFromY(e.clientY)
      }}
      onDoubleClick={() => onChange(min + 0.75 * (max - min))}
    >
      <div className="absolute left-1/2 top-0 bottom-0 w-1 -translate-x-1/2 rounded bg-[#26262e]" />
      <div
        className="absolute left-1/2 w-1 -translate-x-1/2 rounded"
        style={{ bottom: 0, height: `${norm * 100}%`, background: `${color}55` }}
      />
      <div
        className="absolute left-1/2 h-3.5 w-7 -translate-x-1/2 rounded-sm border border-white/20 bg-[#2a2a34] shadow-md"
        style={{ top: `calc(${(1 - norm) * 100}% - 7px)`, boxShadow: `0 0 6px ${color}44` }}
      >
        <div className="mx-1 mt-[5.5px] h-0.5 rounded" style={{ background: color }} />
      </div>
    </div>
  )
}

interface ToggleProps {
  on: boolean
  onClick: () => void
  label: string
  color?: string
  className?: string
  title?: string
}

export function Toggle({ on, onClick, label, color = '#00ff9f', className = '', title }: ToggleProps) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
        on ? 'border-transparent text-black' : 'border-[#33333f] text-dim hover:text-txt hover:border-[#4a4a58]'
      } ${className}`}
      style={on ? { background: color, boxShadow: `0 0 10px ${color}66` } : undefined}
    >
      {label}
    </button>
  )
}

interface SelectBoxProps<T extends string> {
  value: T
  options: readonly T[] | T[]
  onChange: (v: T) => void
  labels?: Record<string, string>
  className?: string
}

export function SelectBox<T extends string>({ value, options, onChange, labels, className = '' }: SelectBoxProps<T>) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`rounded-md border border-[#33333f] bg-[#1a1a21] px-1.5 py-1 text-[11px] text-txt outline-none hover:border-[#4a4a58] ${className}`}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {labels?.[o] ?? o}
        </option>
      ))}
    </select>
  )
}
