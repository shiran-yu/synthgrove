import { useCallback, useEffect, useRef, useState } from 'react'

interface OscilloscopeProps {
  analyser: AnalyserNode | null
  isPlaying: boolean
  previewWave: Float32Array
  previewSpectrum: number[]
  spectralCentroidHz: number
  computeMs: number
}

export function Oscilloscope({
  analyser,
  isPlaying,
  previewWave,
  previewSpectrum,
  spectralCentroidHz,
  computeMs,
}: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [viewMode, setViewMode] = useState<'dual' | 'wave' | 'fft'>('dual')
  const [peakPct, setPeakPct] = useState(0)

  const renderFrame = useCallback(
    (timeData?: Uint8Array<ArrayBuffer>, freqData?: Uint8Array<ArrayBuffer>, liveSignal = false) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = canvas.clientWidth || 420
      const height = canvas.clientHeight || 148
      const targetW = Math.floor(width * dpr)
      const targetH = Math.floor(height * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, width, height)

      // Subtle hardware graticule grid
      ctx.strokeStyle = 'rgba(240, 168, 75, 0.08)'
      ctx.lineWidth = 1
      for (let gx = 1; gx < 8; gx++) {
        const x = (width / 8) * gx
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
      for (let gy = 1; gy < 4; gy++) {
        const y = (height / 4) * gy
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
        ctx.stroke()
      }

      // Center zero-axis
      ctx.strokeStyle = 'rgba(240, 168, 75, 0.16)'
      ctx.beginPath()
      ctx.moveTo(0, height / 2)
      ctx.lineTo(width, height / 2)
      ctx.stroke()

      // 48-band real FFT spectrum (live AnalyserNode OR real Radix-2 probe FFT)
      if (viewMode === 'dual' || viewMode === 'fft') {
        const barCount = 48
        const barW = width / barCount
        const maxBarH = viewMode === 'fft' ? height * 0.86 : height * 0.44
        const sharedGrad = ctx.createLinearGradient(0, height, 0, height - maxBarH)
        sharedGrad.addColorStop(0, 'rgba(88, 214, 141, 0.16)')
        sharedGrad.addColorStop(
          1,
          liveSignal ? 'rgba(240, 168, 75, 0.56)' : 'rgba(240, 168, 75, 0.30)'
        )
        ctx.fillStyle = sharedGrad

        for (let b = 0; b < barCount; b++) {
          let mag = 0
          if (liveSignal && freqData) {
            const idx = Math.min(
              freqData.length - 1,
              Math.floor(Math.pow(b / barCount, 1.55) * 260)
            )
            mag = freqData[idx] / 255
          } else {
            mag = previewSpectrum[b] ?? 0.04
          }
          const barH = Math.max(2, mag * maxBarH)
          ctx.fillRect(b * barW + 1, height - barH, Math.max(1.5, barW - 2), barH)
        }
      }

      // Phosphor Oscilloscope Trace
      if (viewMode === 'dual' || viewMode === 'wave') {
        ctx.save()
        ctx.shadowColor = liveSignal ? 'rgba(240, 168, 75, 0.7)' : 'rgba(240, 168, 75, 0.35)'
        ctx.shadowBlur = liveSignal ? 10 : 5
        ctx.strokeStyle = liveSignal ? '#f6b963' : '#d69541'
        ctx.lineWidth = liveSignal ? 2.1 : 1.7
        ctx.beginPath()

        if (liveSignal && timeData) {
          let startIdx = 0
          for (let i = 1; i < timeData.length / 2; i++) {
            if (timeData[i - 1] < 128 && timeData[i] >= 128) {
              startIdx = i
              break
            }
          }
          const drawLen = Math.min(512, timeData.length - startIdx)
          for (let i = 0; i < drawLen; i++) {
            const x = (i / (drawLen - 1)) * width
            const v = (timeData[startIdx + i] - 128) / 128
            const y = height * 0.48 - v * height * 0.4
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
        } else {
          for (let i = 0; i < previewWave.length; i++) {
            const x = (i / Math.max(1, previewWave.length - 1)) * width
            const y = height * 0.48 - previewWave[i] * height * 0.36
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
        }
        ctx.stroke()
        ctx.restore()
      }

      ctx.restore()
    },
    [previewWave, previewSpectrum, viewMode]
  )

  // When idle: render on demand whenever previewWave / previewSpectrum / viewMode / size changes
  // (zero idle requestAnimationFrame burn). When playing: run live animation loop.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    if (!isPlaying || !analyser) {
      setPeakPct(0)
      renderFrame()
      const ro =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => renderFrame())
          : null
      ro?.observe(canvas)
      return () => ro?.disconnect()
    }

    let rafId = 0
    let frameCount = 0
    const timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize))
    const freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))

    const loop = () => {
      analyser.getByteTimeDomainData(timeData)
      analyser.getByteFrequencyData(freqData)
      let maxDev = 0
      for (let i = 0; i < timeData.length; i += 4) {
        const d = Math.abs(timeData[i] - 128)
        if (d > maxDev) maxDev = d
      }
      const liveSignal = maxDev > 2
      if (frameCount++ % 4 === 0) {
        setPeakPct(Math.min(100, Math.round((maxDev / 118) * 100)))
      }
      renderFrame(timeData, freqData, liveSignal)
      rafId = window.requestAnimationFrame(loop)
    }

    rafId = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(rafId)
  }, [analyser, isPlaying, renderFrame])

  return (
    <div className="scope-frame relative rounded-xl border border-[#f0a84b]/20 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-white/5 bg-black/30">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-block w-2 h-2 rounded-full shrink-0 ${
              isPlaying ? 'bg-[#58d68d] shadow-[0_0_8px_#58d68d]' : 'bg-[#f0a84b]/70'
            }`}
          />
          <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#d9ccb9] truncate">
            {isPlaying ? 'Live Scope · Audio Out' : 'DSP Probe · 48-Band FFT'}
          </span>
          {isPlaying && (
            <div
              className="hidden sm:flex items-center gap-1 ml-1"
              aria-label={`Output level ${peakPct} percent`}
            >
              <div className="w-14 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    peakPct > 86 ? 'bg-[#e07a5f]' : 'bg-[#58d68d]'
                  }`}
                  style={{ width: `${peakPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono-tech text-[10px] text-[#b8ab9b]">
            Centroid <strong className="text-[#f0a84b]">{spectralCentroidHz} Hz</strong> · Vec{' '}
            <strong className="text-[#58d68d]">{computeMs} ms</strong>
          </span>
          <div
            className="flex items-center rounded-md bg-white/5 p-0.5 text-[10px] font-mono-tech"
            role="group"
            aria-label="Oscilloscope view mode"
          >
            {(['dual', 'wave', 'fft'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={viewMode === m}
                onClick={() => setViewMode(m)}
                className={`px-2 py-0.5 rounded uppercase transition ${
                  viewMode === m
                    ? 'bg-[#f0a84b]/25 text-[#f6c177]'
                    : 'text-[#a89c8d] hover:text-[#f3ece0]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="block w-full h-[148px]"
        aria-label="Real-time audio oscilloscope and 48-band FFT spectrum analyzer"
      />
    </div>
  )
}
