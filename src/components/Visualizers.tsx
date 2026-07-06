import { useEffect, useRef } from 'react'
import { engine } from '../audio/engine'

function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let raf = 0
    const tick = () => {
      const canvas = ref.current
      if (canvas) {
        const dpr = window.devicePixelRatio || 1
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr
          canvas.height = h * dpr
        }
        const ctx = canvas.getContext('2d')
        if (ctx && w > 0) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          draw(ctx, w, h)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [draw])

  return ref
}

function Oscilloscope() {
  const ref = useCanvas((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

    const analyser = engine.master?.waveform
    if (!analyser) return
    const values = analyser.getValue() as Float32Array
    ctx.strokeStyle = '#00ff9f'
    ctx.lineWidth = 1.5
    ctx.shadowColor = '#00ff9f'
    ctx.shadowBlur = 6
    ctx.beginPath()
    for (let i = 0; i < values.length; i++) {
      const x = (i / (values.length - 1)) * w
      const y = h / 2 - values[i] * h * 0.48
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.shadowBlur = 0
  })
  return <canvas ref={ref} className="h-full w-full" />
}

function Spectrum() {
  const ref = useCanvas((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    const analyser = engine.master?.fft
    if (!analyser) return
    const values = analyser.getValue() as Float32Array
    const bars = 64
    const step = Math.floor(values.length / bars)
    const barW = w / bars
    for (let i = 0; i < bars; i++) {
      let sum = 0
      for (let j = 0; j < step; j++) sum += values[i * step + j]
      const db = sum / step
      const n = Math.max(0, Math.min(1, (db + 100) / 70))
      const barH = n * h
      const grad = ctx.createLinearGradient(0, h, 0, h - barH)
      grad.addColorStop(0, '#00e5ff')
      grad.addColorStop(1, '#00ff9f')
      ctx.fillStyle = grad
      ctx.globalAlpha = 0.4 + n * 0.6
      ctx.fillRect(i * barW + 1, h - barH, barW - 2, barH)
    }
    ctx.globalAlpha = 1
  })
  return <canvas ref={ref} className="h-full w-full" />
}

export default function Visualizers() {
  return (
    <div className="flex h-full gap-2 p-2">
      <div className="glass relative flex-1 overflow-hidden rounded-lg">
        <div className="absolute left-2 top-1 z-10 text-[9px] font-bold uppercase tracking-[0.2em] text-dim">
          Oscilloscope
        </div>
        <Oscilloscope />
      </div>
      <div className="glass relative flex-1 overflow-hidden rounded-lg">
        <div className="absolute left-2 top-1 z-10 text-[9px] font-bold uppercase tracking-[0.2em] text-dim">
          Spectrum
        </div>
        <Spectrum />
      </div>
    </div>
  )
}
