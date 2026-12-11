import { useMemo, useState } from 'react'
import { Compass, Play, Radar, Search, Sparkles, X } from 'lucide-react'
import type {
  PatchCategory,
  PatchRecord,
  SearchPatchResult,
  SimilarPatchResult,
  TimbreAxes,
} from '../types/synth'

interface TimbreAtlasViewProps {
  isOffline?: boolean
  allPatches: PatchRecord[]
  liveAxes: TimbreAxes
  similarPatches: SimilarPatchResult[]
  searchResults: SearchPatchResult[]
  searchQuery: string
  selectedCategory: PatchCategory | null
  blendAcoustic: boolean
  isSearching: boolean
  onSearchChange: (q: string) => void
  onCategoryChange: (cat: PatchCategory | null) => void
  onBlendToggle: (blend: boolean) => void
  onRunSearch: () => void
  onLoadPatch: (patch: PatchRecord) => void
  onAuditionPatch: (patch: PatchRecord) => void
  onSetMorphTarget: (patch: PatchRecord) => void
}

const CATEGORIES: Array<{ id: PatchCategory | null; label: string }> = [
  { id: null, label: 'All' },
  { id: 'bass', label: 'Bass' },
  { id: 'lead', label: 'Lead' },
  { id: 'pad', label: 'Pad' },
  { id: 'pluck', label: 'Pluck' },
  { id: 'keys', label: 'Keys' },
  { id: 'arp', label: 'Arp' },
  { id: 'fx', label: 'FX' },
]

// 7 perceptually distinct category hues
const CAT_COLORS: Record<string, string> = {
  bass: '#e07a5f',
  lead: '#f0a84b',
  pad: '#56b4e9',
  pluck: '#58d68d',
  keys: '#c792ea',
  arp: '#2dd4bf',
  fx: '#f472b6',
}

export function TimbreAtlasView({
  isOffline = false,
  allPatches,
  liveAxes,
  similarPatches,
  searchResults,
  searchQuery,
  selectedCategory,
  blendAcoustic,
  isSearching,
  onSearchChange,
  onCategoryChange,
  onBlendToggle,
  onRunSearch,
  onLoadPatch,
  onAuditionPatch,
  onSetMorphTarget,
}: TimbreAtlasViewProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const hasActiveFilter = Boolean(searchQuery.trim() || selectedCategory)
  const displayList = hasActiveFilter ? searchResults : searchResults.length > 0 ? searchResults : allPatches
  const matchedIds = useMemo(() => new Set(displayList.map((d) => d.id)), [displayList])

  const toPctX = (x: number) => `${Math.max(6, Math.min(94, ((x + 1) / 2) * 100))}%`
  const toPctY = (y: number) => `${Math.max(8, Math.min(92, ((1 - y) / 2) * 100))}%`

  const neighborIds = useMemo(
    () => new Set(similarPatches.slice(0, 4).map((n) => n.id)),
    [similarPatches]
  )

  // Always show non-colliding permanent labels ONLY on hovered dot, top-1 search hit, or top-2 neighbors
  const pinnedLabelPlacement = useMemo(() => {
    const placements = new Map<string, 'top' | 'bottom'>()
    const topIds: string[] = []
    if (hasActiveFilter && displayList[0]) {
      topIds.push(displayList[0].id)
    }
    for (const n of similarPatches.slice(0, 2)) {
      if (!topIds.includes(n.id)) topIds.push(n.id)
    }

    const placed: Array<{ x: number; y: number }> = []
    for (const id of topIds.slice(0, 2)) {
      const p = allPatches.find((item) => item.id === id)
      if (!p) continue
      const x = p.timbre_axes?.atlasX ?? 0
      const y = p.timbre_axes?.atlasY ?? 0
      const nearExisting = placed.some(
        (prev) => Math.abs(prev.x - x) < 0.35 && Math.abs(prev.y - y) < 0.25
      )
      placements.set(id, nearExisting || y > 0.72 ? 'bottom' : 'top')
      placed.push({ x, y })
    }
    return placements
  }, [allPatches, displayList, hasActiveFilter, similarPatches])

  return (
    <div className="space-y-4">
      {/* Hybrid Search Bar */}
      <div className="rounded-xl border border-[#f0a84b]/20 bg-[#161310] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-[#67c8e5] font-mono-tech text-[11px] uppercase tracking-wider">
              <Compass className="w-3.5 h-3.5" />
              <span>
                {isOffline
                  ? 'Offline In-Memory Atlas · 32-D Cosine + Substring Filter'
                  : 'Hybrid PostgreSQL Search · pgvector + tsvector + pg_trgm RRF'}
              </span>
            </div>
            <h2 className="font-serif-display text-2xl sm:text-3xl text-[#fff6e5] mt-0.5">
              Search sounds by ear, mood, or typo-tolerant text
            </h2>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs cursor-pointer select-none">
            <input
              type="checkbox"
              checked={blendAcoustic}
              onChange={(e) => onBlendToggle(e.target.checked)}
              className="accent-[#f0a84b]"
            />
            <Radar className="w-3.5 h-3.5 text-[#f0a84b]" />
            <span className="text-[#e6dccd]">Blend live 32-D pgvector similarity</span>
          </label>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            onRunSearch()
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <label htmlFor="atlas-search" className="sr-only">
              Search patches by sound, mood, or typo-tolerant text
            </label>
            <Search
              className="w-4 h-4 text-[#9a8d7e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="atlas-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder='Try "rezonant" (fuzzy typo!), "crystal bell", "lofi tape", or "ambient"...'
              className="w-full pl-9 pr-8 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e] focus:border-[#f0a84b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0a84b]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#a89c8d] hover:text-[#fff6e5] hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-4 py-2 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-sm transition disabled:opacity-60"
          >
            {isSearching ? 'Querying Atlas…' : 'Search Atlas'}
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by sound category">
          {CATEGORIES.map((c) => (
            <button
              key={c.label}
              type="button"
              aria-pressed={selectedCategory === c.id}
              onClick={() => onCategoryChange(c.id)}
              className={`px-2.5 py-1 rounded-full font-mono-tech text-[11px] transition ${
                selectedCategory === c.id
                  ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold'
                  : 'bg-white/5 text-[#b5a898] hover:bg-white/10'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2D Acoustic Map + Ranked Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 2D Timbre Space Scatter Plot */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#120f0c] p-3 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#b5a898]">
              2D Perceptual Timbre Map (Live Crosshair = Studio)
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[9px] text-[#b5a898]">
              {Object.entries(CAT_COLORS).map(([cat, col]) => (
                <span key={cat} className="inline-flex items-center gap-1 uppercase">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: col }} />
                  {cat}
                </span>
              ))}
            </div>
          </div>

          <div className="relative flex-1 min-h-[360px] rounded-lg border border-[#f0a84b]/15 bg-[radial-gradient(circle_at_center,rgba(240,168,75,0.06),#0b0907_72%)] overflow-hidden">
            {/* Axis Crosshairs & Quadrant Labels (WCAG AA contrast) */}
            <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />

            <span className="absolute top-2 left-3 font-mono-tech text-[9px] uppercase text-[#9a8d7e]">
              Warm &amp; Lush Pads
            </span>
            <span className="absolute top-2 right-3 font-mono-tech text-[9px] uppercase text-[#9a8d7e]">
              Bright &amp; Ethereal Shimmer
            </span>
            <span className="absolute bottom-2 left-3 font-mono-tech text-[9px] uppercase text-[#9a8d7e]">
              Warm Punchy Bass / Sub
            </span>
            <span className="absolute bottom-2 right-3 font-mono-tech text-[9px] uppercase text-[#9a8d7e]">
              Crisp FM Plucks &amp; Zap
            </span>

            {/* Dashed similarity tethers from live crosshair to top 4 pgvector neighbors */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              {similarPatches.slice(0, 4).map((n) => (
                <line
                  key={n.id}
                  x1={toPctX(liveAxes.atlasX)}
                  y1={toPctY(liveAxes.atlasY)}
                  x2={toPctX(n.timbre_axes?.atlasX ?? 0)}
                  y2={toPctY(n.timbre_axes?.atlasY ?? 0)}
                  stroke="rgba(88, 214, 141, 0.35)"
                  strokeWidth="1.3"
                  strokeDasharray="4 3"
                />
              ))}
            </svg>

            {/* Plotted Patch Nodes */}
            {allPatches.map((p) => {
              const x = p.timbre_axes?.atlasX ?? 0
              const y = p.timbre_axes?.atlasY ?? 0
              const isNeighbor = neighborIds.has(p.id)
              const isMatched = !hasActiveFilter || matchedIds.has(p.id)
              const isHovered = hoveredId === p.id
              const pinnedSide = pinnedLabelPlacement.get(p.id)
              const showLabel = isHovered || (isMatched && Boolean(pinnedSide))
              const labelSide = isHovered ? (y > 0.72 ? 'bottom' : 'top') : pinnedSide ?? 'top'
              const color = CAT_COLORS[p.category] ?? '#f0a84b'

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onLoadPatch(p)}
                  onMouseEnter={() => setHoveredId(p.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(p.id)}
                  onBlur={() => setHoveredId((cur) => (cur === p.id ? null : cur))}
                  style={{ left: toPctX(x), top: toPctY(y) }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 group transition-opacity ${
                    isHovered ? 'z-30' : isMatched ? 'z-10 opacity-100' : 'z-0 opacity-20'
                  }`}
                  title={`${p.title} (${p.category}) — click to load`}
                  aria-label={`Load ${p.title} (${p.category})`}
                >
                  <span
                    className={`block rounded-full transition-transform ${
                      hasActiveFilter && isMatched
                        ? 'w-4 h-4 ring-2 ring-[#f0a84b]/85'
                        : isNeighbor
                          ? 'w-4 h-4 ring-2 ring-[#58d68d]/75'
                          : 'w-3 h-3'
                    } ${isHovered ? 'scale-150' : 'group-hover:scale-125'}`}
                    style={{
                      backgroundColor: color,
                      boxShadow: `0 0 12px ${color}88`,
                    }}
                  />
                  <span
                    className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded bg-[#1b1611] border border-white/15 font-mono-tech text-[10px] text-[#fff6e5] transition ${
                      labelSide === 'bottom' ? 'top-5' : '-top-7'
                    } ${showLabel ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                  >
                    {p.title}
                  </span>
                </button>
              )
            })}

            {/* Live Studio Crosshair */}
            <div
              style={{ left: toPctX(liveAxes.atlasX), top: toPctY(liveAxes.atlasY) }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
            >
              <div className="w-7 h-7 rounded-full border-2 border-[#f0a84b] bg-[#f0a84b]/15 animate-pulse flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-[#fff6e5]" />
              </div>
              <span className="absolute left-1/2 -translate-x-1/2 top-8 whitespace-nowrap px-1.5 py-0.5 rounded bg-[#f0a84b] text-[#0e0c0a] font-mono-tech text-[9px] font-bold">
                LIVE STUDIO
              </span>
            </div>
          </div>
        </div>

        {/* Ranked Hybrid Search Results */}
        <section
          aria-label="Ranked search results"
          className="lg:col-span-5 rounded-xl border border-white/10 bg-[#161310] p-3 flex flex-col max-h-[450px]"
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/6">
            <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#b5a898]">
              Ranked Results ({displayList.length})
            </span>
            <span className="font-mono-tech text-[10px] text-[#f0a84b]">
              Click any patch to load
            </span>
          </div>

          {displayList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 text-[#b5a898] gap-2">
              <p className="text-sm font-medium text-[#e6dccd]">No patches matched that query</p>
              <p className="text-xs text-[#9a8d7e]">
                Try a broader term, clear the category filter, or toggle acoustic blending.
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('')
                    onCategoryChange(null)
                  }}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-[#f0a84b]/20 hover:bg-[#f0a84b]/30 border border-[#f0a84b]/40 text-[#f6c177] font-mono-tech text-xs transition"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto pr-1">
              {displayList.map((item) => {
                const asSearch = item as SearchPatchResult
                const vecPct =
                  typeof asSearch.vec_sim === 'number' && asSearch.vec_sim > 0
                    ? Math.round(asSearch.vec_sim * 100)
                    : null
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className="rounded-lg border border-white/8 bg-[#120f0c] hover:border-[#f0a84b]/40 p-2.5 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadPatch(item)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: CAT_COLORS[item.category] ?? '#f0a84b' }}
                          />
                          <span className="text-sm font-semibold text-[#fff6e5] truncate">
                            {item.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#a89c8d] line-clamp-1 mt-0.5">
                          {item.description}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAuditionPatch(item)}
                          className="p-1.5 rounded bg-[#f0a84b]/18 hover:bg-[#f0a84b]/32 text-[#f6c177]"
                          title={`Audition ${item.title}`}
                          aria-label={`Audition ${item.title}`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetMorphTarget(item)}
                          className="p-1.5 rounded bg-[#67c8e5]/15 hover:bg-[#67c8e5]/30 text-[#8bdaf0]"
                          title={`Set ${item.title} as Morph B`}
                          aria-label={`Set ${item.title} as Morph B`}
                        >
                          <Sparkles className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 font-mono-tech text-[10px] text-[#9a8d7e]">
                      <span>
                        {item.author_name}
                        {item.is_system ? ' (Seed)' : ''} · G{item.generation}
                      </span>
                      <div className="flex items-center gap-2">
                        {vecPct !== null && (
                          <span className="text-[#58d68d]">{vecPct}% sonic match</span>
                        )}
                        {typeof asSearch.trgm_sim === 'number' && asSearch.trgm_sim >= 0.15 && (
                          <span className="text-[#67c8e5]">
                            fuzzy {Math.round(asSearch.trgm_sim * 100)}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
