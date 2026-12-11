import { Play, Radar, Sparkles } from 'lucide-react'
import type { AuthUser, PatchRecord, SimilarPatchResult } from '../types/synth'

interface StudioSidebarProps {
  isOffline: boolean
  user: AuthUser | null
  patches: PatchRecord[]
  groveOrderedPatches: PatchRecord[]
  activePatchId: string
  groveFilter: 'all' | 'mine'
  onChangeGroveFilter: (f: 'all' | 'mine') => void
  isLoadingCatalog: boolean
  similarPatches: SimilarPatchResult[]
  similarError: string | null
  isScanningSimilar: boolean
  onRescanSimilar: () => void
  onLoadPatch: (patch: PatchRecord) => void
  onAuditionPatch: (patch: PatchRecord) => void
  onSetMorphTarget: (patch: PatchRecord) => void
  onOpenTreeTab: () => void
}

export function StudioSidebar({
  isOffline,
  user,
  patches,
  groveOrderedPatches,
  activePatchId,
  groveFilter,
  onChangeGroveFilter,
  isLoadingCatalog,
  similarPatches,
  similarError,
  isScanningSimilar,
  onRescanSimilar,
  onLoadPatch,
  onAuditionPatch,
  onSetMorphTarget,
  onOpenTreeTab,
}: StudioSidebarProps) {
  return (
    <aside className="xl:col-span-4 space-y-3.5">
      {/* pgvector / Local Acoustic Similarity Rail */}
      <section className="rounded-xl border border-[#58d68d]/22 bg-panel p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-wider text-[#58d68d]">
              <Radar className="w-3.5 h-3.5" />
              <span>{isOffline ? 'Local Cosine · Sonic Neighbors' : 'pgvector · Sonic Neighbors'}</span>
            </div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Closest patches by 32-D acoustic cosine similarity
            </p>
          </div>
          <button
            type="button"
            onClick={onRescanSimilar}
            disabled={isScanningSimilar}
            className="px-2.5 py-1 rounded-md bg-[#58d68d]/15 hover:bg-[#58d68d]/28 text-[#7be2a5] font-mono-tech text-[10px] transition shrink-0"
          >
            {isScanningSimilar ? 'Scanning…' : 'Re-Scan'}
          </button>
        </div>

        {similarError && (
          <p
            role="alert"
            className="text-[11px] text-[#ffd5ca] bg-[#e07a5f]/15 border border-[#e07a5f]/35 rounded-lg px-2.5 py-1.5"
          >
            {similarError}
          </p>
        )}

        <div className="space-y-2">
          {isLoadingCatalog && similarPatches.length === 0 ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[88px] rounded-lg border border-white/6 bg-white/4 animate-pulse"
              />
            ))
          ) : similarPatches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/12 p-5 text-center text-xs text-ink-muted">
              No sonic neighbors yet — tweak a knob or click <strong className="text-[#7be2a5]">Re-Scan</strong>.
            </div>
          ) : (
            similarPatches.map((n) => {
              const pct = Math.max(0, Math.round(n.similarity * 1000) / 10)
              return (
                <div
                  key={n.id}
                  className="rounded-lg border border-white/8 bg-[#120f0c] hover:border-[#58d68d]/40 p-2.5 transition space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadPatch(n)}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <div className="text-sm font-semibold text-[#fff6e5] group-hover:text-[#f0a84b] truncate transition">
                        {n.title}
                      </div>
                      <div className="font-mono-tech text-[10px] text-ink-muted truncate">
                        {n.category} · G{n.generation} · {n.author_name}
                        {n.is_system ? ' (Seed)' : ''}
                      </div>
                    </button>
                    <span className="shrink-0 font-mono-tech text-xs font-semibold px-2 py-0.5 rounded bg-[#58d68d]/15 text-[#58d68d] tabular-nums">
                      {pct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="w-full h-1 rounded-full bg-white/6 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#f0a84b] to-[#58d68d]"
                      style={{ width: `${Math.min(100, Math.max(8, pct))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAuditionPatch(n)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f0a84b]/18 hover:bg-[#f0a84b]/30 text-[#f6c177] font-mono-tech text-[10px]"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" />
                        Hear
                      </button>
                      <button
                        type="button"
                        onClick={() => onLoadPatch(n)}
                        className="px-2 py-0.5 rounded bg-white/6 hover:bg-white/12 text-[#e8ded0] font-mono-tech text-[10px]"
                      >
                        Load
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSetMorphTarget(n)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#67c8e5]/15 hover:bg-[#67c8e5]/28 text-[#8bdaf0] font-mono-tech text-[10px]"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      Morph B
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </section>

      {/* Living Grove Quick Browser */}
      <section className="rounded-xl border border-white/10 bg-panel p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#f0a84b]">
              Living Grove ({groveOrderedPatches.length})
            </span>
            {user && (
              <div className="inline-flex rounded bg-white/5 p-0.5 font-mono-tech text-[10px]">
                <button
                  type="button"
                  aria-pressed={groveFilter === 'all'}
                  onClick={() => onChangeGroveFilter('all')}
                  className={`px-1.5 py-0.5 rounded ${
                    groveFilter === 'all'
                      ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold'
                      : 'text-ink-muted'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  aria-pressed={groveFilter === 'mine'}
                  onClick={() => onChangeGroveFilter('mine')}
                  className={`px-1.5 py-0.5 rounded ${
                    groveFilter === 'mine'
                      ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold'
                      : 'text-ink-muted'
                  }`}
                >
                  Mine
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenTreeTab}
            className="font-mono-tech text-[10px] text-[#58d68d] hover:underline shrink-0"
          >
            Open Tree View →
          </button>
        </div>

        <div className="space-y-1 max-h-[340px] overflow-y-auto pr-1">
          {isLoadingCatalog && patches.length === 0 ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-8 rounded-lg bg-white/4 animate-pulse" />
            ))
          ) : groveOrderedPatches.length === 0 ? (
            <p className="text-xs text-ink-muted py-6 text-center">
              No personal patches yet — tweak a sound and click Fork into Tree.
            </p>
          ) : (
            groveOrderedPatches.map((p) => {
              const selected = p.id === activePatchId
              return (
                <div
                  key={p.id}
                  style={{ paddingLeft: `${8 + Math.min(3, p.generation) * 12}px` }}
                  className={`flex items-center justify-between gap-2 pr-2.5 py-1.5 rounded-lg border transition ${
                    selected
                      ? 'border-[#f0a84b] bg-[#f0a84b]/14'
                      : 'border-transparent hover:border-white/10 hover:bg-white/4'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onLoadPatch(p)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tech text-[10px] text-[#58d68d] shrink-0">
                        {p.generation > 0 ? '└ ' : ''}G{p.generation}
                      </span>
                      <span className="text-xs font-medium text-[#fff6e5] truncate">{p.title}</span>
                      {!p.is_public && (
                        <span className="font-mono-tech text-[9px] px-1 rounded bg-[#67c8e5]/20 text-[#67c8e5]">
                          PRIV
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono-tech text-[10px] uppercase text-ink-muted">
                      {p.category}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAuditionPatch(p)}
                      className="p-1 rounded hover:bg-[#f0a84b]/25 text-[#f0a84b]"
                      aria-label={`Audition ${p.title}`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </section>
    </aside>
  )
}
