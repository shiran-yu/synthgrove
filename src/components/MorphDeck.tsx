import type { CSSProperties } from 'react'
import { Sparkles } from 'lucide-react'
import type { PatchRecord } from '../types/synth'

interface MorphDeckProps {
  patches: PatchRecord[]
  activePatchId: string
  morphTarget: PatchRecord | null
  morphMix: number
  onSelectTarget: (patch: PatchRecord | null) => void
  onChangeMix: (mix: number) => void
  onFreezeMorph: () => void
}

export function MorphDeck({
  patches,
  activePatchId,
  morphTarget,
  morphMix,
  onSelectTarget,
  onChangeMix,
  onFreezeMorph,
}: MorphDeckProps) {
  const morphPct = Math.round(morphMix * 100)

  return (
    <div className="rounded-xl border border-[#67c8e5]/20 bg-[#141618] px-3.5 py-2.5 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1.5 text-xs font-mono-tech text-[#67c8e5] shrink-0">
        <Sparkles className="w-3.5 h-3.5" />
        <span>A/B Morph</span>
      </div>

      <select
        aria-label="Select Morph Target Patch B"
        value={morphTarget?.id ?? ''}
        onChange={(e) => {
          const found = patches.find((p) => p.id === e.target.value) ?? null
          onSelectTarget(found)
        }}
        className="px-2.5 py-1 rounded-md bg-[#0e0c0a] border border-white/12 text-xs text-[#f3ece0] max-w-[190px]"
      >
        <option value="">Choose Target B…</option>
        {patches
          .filter((p) => p.id !== activePatchId)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} ({p.category})
            </option>
          ))}
      </select>

      <div className="flex-1 min-w-[140px] flex items-center gap-2">
        <span className="font-mono-tech text-[10px] text-[#f0a84b]">A</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          disabled={!morphTarget}
          value={morphMix}
          onChange={(e) => onChangeMix(Number(e.target.value))}
          style={{ '--fill-pct': `${morphPct}%` } as CSSProperties}
          className="synth-slider cyan-thumb flex-1 disabled:opacity-40"
          aria-label="A/B Morph blend ratio"
        />
        <span className="font-mono-tech text-[10px] text-[#67c8e5]">B</span>
        <span className="font-mono-tech text-[10px] text-[#8bdaf0] w-8 text-right tabular-nums">
          {morphPct}%
        </span>
      </div>

      {morphTarget && morphMix > 0.02 && (
        <button
          type="button"
          onClick={onFreezeMorph}
          className="px-2.5 py-1 rounded-md bg-[#67c8e5]/20 hover:bg-[#67c8e5]/35 text-[#a5e5f7] font-mono-tech text-[10px] transition"
        >
          Freeze Blend
        </button>
      )}
    </div>
  )
}
