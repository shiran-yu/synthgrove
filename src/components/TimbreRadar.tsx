import type { TimbreAxes } from '../types/synth'

interface TimbreRadarProps {
  axes: TimbreAxes
  compareAxes?: TimbreAxes | null
  compareLabel?: string | null
  vector: number[]
}

const METRICS: Array<{ key: keyof TimbreAxes; label: string }> = [
  { key: 'warmth', label: 'Warmth' },
  { key: 'brightness', label: 'Bright' },
  { key: 'shimmer', label: 'Shimmer' },
  { key: 'space', label: 'Space' },
  { key: 'grit', label: 'Grit' },
  { key: 'punch', label: 'Punch' },
]

function safeAxisValue(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, n))
}

function polygonPoints(axes: TimbreAxes, cx: number, cy: number, radius: number): string {
  return METRICS.map((m, idx) => {
    const angle = (Math.PI * 2 * idx) / METRICS.length - Math.PI / 2
    const val = safeAxisValue(axes?.[m.key]) / 100
    const r = Math.max(0.1, val) * radius
    return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`
  }).join(' ')
}

export function TimbreRadar({ axes, compareAxes, compareLabel, vector }: TimbreRadarProps) {
  const cx = 114
  const cy = 92
  const radius = 56
  const safeVector = (vector ?? []).map((v) => (Number.isFinite(v) ? v : 0))
  const l2Norm = safeVector.length > 0 ? Math.hypot(...safeVector).toFixed(3) : '0.000'

  return (
    <div className="h-full rounded-xl border border-white/10 bg-[#14110e] p-3 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#b8ab9b]">
          6-Axis Timbre Radar
        </span>
        {compareAxes && compareLabel ? (
          <span
            className="inline-flex items-center gap-1 font-mono-tech text-[10px] text-[#67c8e5] truncate max-w-[140px]"
            title={`Comparing Live Studio (Amber) against ${compareLabel} (Cyan)`}
          >
            <span className="w-2 h-2 rounded-full bg-[#67c8e5] shrink-0" />
            <span className="truncate">{compareLabel}</span>
          </span>
        ) : (
          <span className="font-mono-tech text-[10px] text-[#58d68d]">On-Device DSP</span>
        )}
      </div>

      <div className="flex items-center justify-center flex-1">
        <svg
          viewBox="0 0 228 184"
          className="w-full max-w-[228px] h-[160px]"
          role="img"
          aria-label="Six-axis acoustic timbre radar chart"
        >
          {[0.33, 0.66, 1].map((scale) => {
            const pts = METRICS.map((_, idx) => {
              const angle = (Math.PI * 2 * idx) / METRICS.length - Math.PI / 2
              return `${(cx + Math.cos(angle) * radius * scale).toFixed(1)},${(
                cy + Math.sin(angle) * radius * scale
              ).toFixed(1)}`
            }).join(' ')
            return (
              <polygon
                key={scale}
                points={pts}
                fill="none"
                stroke="rgba(243, 236, 224, 0.12)"
                strokeWidth="1"
              />
            )
          })}

          {METRICS.map((m, idx) => {
            const angle = (Math.PI * 2 * idx) / METRICS.length - Math.PI / 2
            const x2 = cx + Math.cos(angle) * radius
            const y2 = cy + Math.sin(angle) * radius
            const lx = cx + Math.cos(angle) * (radius + 24)
            const ly = cy + Math.sin(angle) * (radius + 19)
            return (
              <g key={m.key}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={x2}
                  y2={y2}
                  stroke="rgba(243, 236, 224, 0.10)"
                  strokeWidth="1"
                />
                <text
                  x={lx}
                  y={ly + 3.5}
                  textAnchor="middle"
                  fill="#cbbeb0"
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {m.label}
                </text>
              </g>
            )
          })}

          {compareAxes && (
            <polygon
              points={polygonPoints(compareAxes, cx, cy, radius)}
              fill="rgba(103, 200, 229, 0.22)"
              stroke="#67c8e5"
              strokeWidth="1.8"
              strokeDasharray="4 2.5"
            />
          )}

          <polygon
            points={polygonPoints(axes, cx, cy, radius)}
            fill="rgba(240, 168, 75, 0.25)"
            stroke="#f0a84b"
            strokeWidth="2"
          />
        </svg>
      </div>

      {/* Centered 32-D pgvector Acoustic Fingerprint sparkline (signed bars from center line) */}
      <div className="mt-1 pt-2 border-t border-white/6">
        <div className="flex items-center justify-between text-[10px] font-mono-tech text-[#9a8d7e] mb-1">
          <span>pgvector(32) centered</span>
          <span>L2 = {l2Norm}</span>
        </div>
        <div className="relative flex items-center gap-[2px] h-7" aria-hidden="true">
          <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
          {safeVector.slice(0, 32).map((val, idx) => {
            const pct = Math.max(8, Math.min(48, Math.round(Math.abs(val) * 145)))
            const positive = val >= 0
            return (
              <div key={idx} className="relative flex-1 h-full">
                <div
                  className={`absolute inset-x-0 rounded-[1px] transition-all duration-150 ${
                    positive ? 'bg-[#f0a84b]/85' : 'bg-[#67c8e5]/75'
                  }`}
                  style={
                    positive
                      ? { bottom: '50%', height: `${pct}%` }
                      : { top: '50%', height: `${pct}%` }
                  }
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
