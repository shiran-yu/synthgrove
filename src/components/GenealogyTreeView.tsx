import { useMemo } from 'react'
import { GitBranch, GitFork, Layers, Play, Sparkles, Square, Waves } from 'lucide-react'
import type { PatchRecord } from '../types/synth'
import { rankDiffEntries } from '../audio/fingerprint'

interface GenealogyTreeViewProps {
  allPatches: PatchRecord[]
  treePatches: PatchRecord[]
  activePatchId: string
  morphTargetId: string | null
  isEvolving: boolean
  evolvingPatchId: string | null
  evolutionStepLabel: string | null
  onPlayEvolution: (branch: PatchRecord[]) => void
  onStopEvolution: () => void
  onSelectRoot: (patch: PatchRecord) => void
  onLoadPatch: (patch: PatchRecord) => void
  onAuditionPatch: (patch: PatchRecord) => void
  onSetMorphTarget: (patch: PatchRecord) => void
  onForkFrom: (patch: PatchRecord) => void
}

function leafLabel(lineage: string): string {
  const parts = lineage.split('.')
  const last = parts[parts.length - 1] ?? lineage
  return parts.length > 1 ? `…${last}` : last
}

export function GenealogyTreeView({
  allPatches,
  treePatches,
  activePatchId,
  morphTargetId,
  isEvolving,
  evolvingPatchId,
  evolutionStepLabel,
  onPlayEvolution,
  onStopEvolution,
  onSelectRoot,
  onLoadPatch,
  onAuditionPatch,
  onSetMorphTarget,
  onForkFrom,
}: GenealogyTreeViewProps) {
  const roots = useMemo(
    () =>
      allPatches
        .filter((p) => p.generation === 0)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [allPatches]
  )

  // Order nodes cleanly by parent X order (DFS traversal) so Bezier connectors never cross!
  const { generations, branchesByLeafId, featuredBranch } = useMemo(() => {
    const byId = new Map(treePatches.map((p) => [p.id, p]))
    const childrenMap = new Map<string, PatchRecord[]>()
    for (const p of treePatches) {
      if (p.parent_id && byId.has(p.parent_id)) {
        const list = childrenMap.get(p.parent_id) ?? []
        list.push(p)
        childrenMap.set(p.parent_id, list)
      }
    }
    childrenMap.forEach((list) => list.sort((a, b) => a.lineage.localeCompare(b.lineage)))

    const rootNode = treePatches.find((p) => p.generation === 0) ?? treePatches[0]
    const orderedByGen = new Map<number, PatchRecord[]>()
    const visited = new Set<string>()
    const branchMap = new Map<string, PatchRecord[]>()

    const dfs = (node: PatchRecord, path: PatchRecord[]) => {
      if (visited.has(node.id)) return
      visited.add(node.id)
      const nextPath = [...path, node]
      branchMap.set(node.id, nextPath)
      const genList = orderedByGen.get(node.generation) ?? []
      genList.push(node)
      orderedByGen.set(node.generation, genList)
      for (const child of childrenMap.get(node.id) ?? []) {
        dfs(child, nextPath)
      }
    }

    if (rootNode) dfs(rootNode, [])
    // Append any disconnected nodes defensively
    for (const p of treePatches) {
      if (!visited.has(p.id)) {
        const genList = orderedByGen.get(p.generation) ?? []
        genList.push(p)
        orderedByGen.set(p.generation, genList)
        branchMap.set(p.id, [p])
      }
    }

    // Pick best multi-generation branch: deepest descendant of activePatch (or deepest in tree)
    let best: PatchRecord[] = rootNode ? [rootNode] : []
    branchMap.forEach((branch) => {
      const includesActive = branch.some((n) => n.id === activePatchId)
      const bestIncludesActive = best.some((n) => n.id === activePatchId)
      if (
        (includesActive && !bestIncludesActive && branch.length > 1) ||
        (includesActive === bestIncludesActive && branch.length > best.length)
      ) {
        best = branch
      }
    })
    if (best.length < 2) {
      branchMap.forEach((branch) => {
        if (branch.length > best.length) best = branch
      })
    }

    return {
      generations: Array.from(orderedByGen.entries()).sort((a, b) => a[0] - b[0]),
      branchesByLeafId: branchMap,
      featuredBranch: best,
    }
  }, [treePatches, activePatchId])

  // Compute SVG node coordinates for curved botanical connector lines
  const layout = useMemo(() => {
    const colW = 308
    const rowH = 224
    const padX = 24
    const padY = 24
    const coords = new Map<string, { x: number; y: number }>()
    let maxCols = 1

    generations.forEach(([, nodes], rowIdx) => {
      maxCols = Math.max(maxCols, nodes.length)
      nodes.forEach((n, idx) => {
        coords.set(n.id, {
          x: padX + idx * colW,
          y: padY + rowIdx * rowH,
        })
      })
    })

    const totalWidth = Math.max(660, padX * 2 + maxCols * colW - 24)
    generations.forEach(([, nodes]) => {
      const rowWidth = nodes.length * colW - 24
      const offsetX = Math.max(0, (totalWidth - padX * 2 - rowWidth) / 2)
      nodes.forEach((n) => {
        const c = coords.get(n.id)
        if (c) coords.set(n.id, { x: c.x + offsetX, y: c.y })
      })
    })

    const totalHeight = Math.max(410, padY * 2 + generations.length * rowH)
    return { coords, totalWidth, totalHeight, cardW: 282, cardH: 178 }
  }, [generations])

  const activeRoot = treePatches.find((p) => p.generation === 0) ?? roots[0]
  const canEvolve = featuredBranch.length >= 2

  return (
    <div className="space-y-4">
      {/* Header, Play Lineage Evolution & Root Tree Switcher */}
      <div className="rounded-xl border border-[#f0a84b]/20 bg-[#161310] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#58d68d] font-mono-tech text-[11px] uppercase tracking-wider">
              <GitBranch className="w-3.5 h-3.5" />
              <span>PostgreSQL ltree · Living Patch Genealogy</span>
            </div>
            <h2 className="font-serif-display text-2xl sm:text-3xl text-[#fff6e5] mt-0.5">
              Every sound carries its full evolutionary tree
            </h2>
            <p className="text-xs text-[#b5a898] mt-1 max-w-2xl">
              Powered by PostgreSQL <code className="font-mono-tech text-[#f0a84b]">ltree</code>{' '}
              lineage paths with leakproof B-tree <code className="font-mono-tech text-[#58d68d]">root_id</code>{' '}
              lookup under RLS. Inspect perceptually ranked knob deltas, morph any two generations,
              or play a continuous evolution sweep from root to leaf.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEvolve && (
              <button
                type="button"
                onClick={() =>
                  isEvolving ? onStopEvolution() : onPlayEvolution(featuredBranch)
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-xs transition ${
                  isEvolving
                    ? 'bg-[#e07a5f] hover:bg-[#eb896e] text-[#0e0c0a]'
                    : 'bg-[#58d68d] hover:bg-[#6fe09f] text-[#0e0c0a]'
                }`}
              >
                {isEvolving ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Evolution</span>
                  </>
                ) : (
                  <>
                    <Waves className="w-3.5 h-3.5" />
                    <span>
                      Play Evolution (G0 → G{featuredBranch[featuredBranch.length - 1].generation})
                    </span>
                  </>
                )}
              </button>
            )}
            {isEvolving && evolutionStepLabel && (
              <span className="font-mono-tech text-[11px] px-2.5 py-1.5 rounded-lg bg-[#58d68d]/15 border border-[#58d68d]/35 text-[#7be2a5]">
                {evolutionStepLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-white/6">
          {roots.map((root) => {
            const selected = activeRoot?.id === root.id
            return (
              <button
                key={root.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectRoot(root)}
                className={`px-3 py-2 rounded-lg border text-left transition ${
                  selected
                    ? 'border-[#f0a84b] bg-[#f0a84b]/15 text-[#fff6e5]'
                    : 'border-white/10 bg-[#120f0c] text-[#c5b9aa] hover:border-white/25'
                }`}
              >
                <div className="text-xs font-semibold">{root.title}</div>
                <div className="font-mono-tech text-[10px] text-[#9a8d7e]">{root.lineage}</div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Interactive Genealogy Canvas */}
      <div className="rounded-xl border border-white/10 bg-[#110e0b] overflow-x-auto p-2">
        {treePatches.length === 0 ? (
          <div className="py-16 text-center text-xs text-ink-muted">
            Select a root SoundTree above to explore its multi-generation <code className="font-mono-tech text-[#f0a84b]">ltree</code> genealogy.
          </div>
        ) : (
        <div
          className="relative mx-auto"
          style={{ width: layout.totalWidth, height: layout.totalHeight }}
        >
          {/* Curved botanical Bezier edges connecting parent -> child */}
          <svg
            width={layout.totalWidth}
            height={layout.totalHeight}
            className="absolute inset-0 pointer-events-none"
            aria-hidden="true"
          >
            {treePatches.map((child) => {
              if (!child.parent_id) return null
              const pPos = layout.coords.get(child.parent_id)
              const cPos = layout.coords.get(child.id)
              if (!pPos || !cPos) return null
              const x1 = pPos.x + layout.cardW / 2
              const y1 = pPos.y + layout.cardH
              const x2 = cPos.x + layout.cardW / 2
              const y2 = cPos.y
              const midY = (y1 + y2) / 2
              const isEvolutionEdge =
                isEvolving &&
                (child.id === evolvingPatchId || child.parent_id === evolvingPatchId)
              const isHighlighted =
                isEvolutionEdge ||
                child.id === activePatchId ||
                child.parent_id === activePatchId

              return (
                <g key={`${child.parent_id}-${child.id}`}>
                  <path
                    d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                    fill="none"
                    stroke={
                      isEvolutionEdge
                        ? '#58d68d'
                        : isHighlighted
                          ? '#f0a84b'
                          : 'rgba(88, 214, 141, 0.42)'
                    }
                    strokeWidth={isEvolutionEdge ? 3 : isHighlighted ? 2.4 : 1.7}
                  />
                  <circle
                    cx={x2}
                    cy={y2}
                    r={3.5}
                    fill={isEvolutionEdge ? '#58d68d' : isHighlighted ? '#f0a84b' : '#58d68d'}
                  />
                </g>
              )
            })}
          </svg>

          {/* Patch Nodes */}
          {treePatches.map((node) => {
            const pos = layout.coords.get(node.id)
            if (!pos) return null
            const isActive = node.id === activePatchId
            const isMorphB = node.id === morphTargetId
            const isNodeEvolving = isEvolving && node.id === evolvingPatchId
            const rankedDiffs = rankDiffEntries(node.param_diff || {})
            const topDiffs = rankedDiffs.slice(0, 3)
            const hiddenDiffCount = Math.max(0, rankedDiffs.length - topDiffs.length)
            const nodeBranch = branchesByLeafId.get(node.id) ?? []

            return (
              <article
                key={node.id}
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: layout.cardW,
                  height: layout.cardH,
                }}
                className={`absolute rounded-xl border p-3 flex flex-col justify-between transition ${
                  isNodeEvolving
                    ? 'border-[#58d68d] bg-[#14221a] shadow-[0_0_26px_rgba(88,214,141,0.3)]'
                    : isActive
                      ? 'border-[#f0a84b] bg-[#211b14] shadow-[0_0_24px_rgba(240,168,75,0.2)]'
                      : isMorphB
                        ? 'border-[#67c8e5] bg-[#141d21]'
                        : 'border-white/12 bg-[#17130f] hover:border-[#f0a84b]/45'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="inline-flex items-center font-mono-tech text-[10px] px-1.5 py-0.5 rounded bg-white/8 text-[#58d68d] shrink-0">
                        G{node.generation} {node.generation === 0 ? 'ROOT' : 'FORK'}
                      </span>
                      {isNodeEvolving && (
                        <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#58d68d] text-[#0e0c0a] font-bold shrink-0">
                          EVOLVING
                        </span>
                      )}
                      {!isNodeEvolving && isActive && (
                        <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#f0a84b] text-[#0e0c0a] font-bold shrink-0">
                          ACTIVE
                        </span>
                      )}
                      {!isNodeEvolving && isMorphB && (
                        <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#67c8e5] text-[#0e0c0a] font-bold shrink-0">
                          MORPH B
                        </span>
                      )}
                    </div>
                    <span className="font-mono-tech text-[10px] uppercase text-[#a89c8d] shrink-0">
                      {node.category} · {node.fork_count}{' '}
                      {node.fork_count === 1 ? 'fork' : 'forks'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onLoadPatch(node)}
                    className="mt-1.5 text-left block w-full group"
                  >
                    <h3 className="text-sm font-semibold text-[#fff6e5] group-hover:text-[#f0a84b] truncate transition">
                      {node.title}
                    </h3>
                    <p
                      className="font-mono-tech text-[10px] text-[#9a8d7e] truncate"
                      title={node.lineage}
                    >
                      {node.author_name}
                      {node.is_system ? ' (Seed)' : ''} · {leafLabel(node.lineage)}
                    </p>
                  </button>

                  {/* Perceptually Ranked Knob Diff Pills from parent */}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {topDiffs.length > 0 ? (
                      <>
                        {topDiffs.map((chip) => (
                          <span
                            key={chip.key}
                            className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#f0a84b]/12 text-[#f6c177] border border-[#f0a84b]/25"
                          >
                            {chip.shortText}
                          </span>
                        ))}
                        {hiddenDiffCount > 0 && (
                          <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-white/6 text-[#b5a898]">
                            +{hiddenDiffCount} more
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#58d68d]/12 text-[#58d68d]">
                        {node.is_system ? 'Starter seed root' : 'Root sound origin'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Node Action Bar */}
                <div className="flex items-center justify-between pt-2 border-t border-white/6">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onAuditionPatch(node)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#f0a84b]/18 hover:bg-[#f0a84b]/30 text-[#f6c177] text-[10px] font-mono-tech transition"
                      title={`Audition ${node.title}`}
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      Hear
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadPatch(node)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/6 hover:bg-white/12 text-[#e8ded0] text-[10px] font-mono-tech transition"
                    >
                      <Layers className="w-2.5 h-2.5" />
                      Load
                    </button>
                    {nodeBranch.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => onPlayEvolution(nodeBranch)}
                        className="p-1 rounded bg-[#58d68d]/14 hover:bg-[#58d68d]/28 text-[#7be2a5] transition"
                        title={`Sweep lineage G0 → G${node.generation} into ${node.title}`}
                        aria-label={`Play evolution sweep to ${node.title}`}
                      >
                        <Waves className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSetMorphTarget(node)}
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-[#67c8e5]/15 hover:bg-[#67c8e5]/28 text-[#8bdaf0] text-[10px] font-mono-tech transition"
                      title={`Load ${node.title} as Morph B target`}
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      Morph B
                    </button>
                    <button
                      type="button"
                      onClick={() => onForkFrom(node)}
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-[#58d68d]/15 hover:bg-[#58d68d]/28 text-[#7be2a5] text-[10px] font-mono-tech transition"
                      title={`Fork a child from ${node.title}`}
                      aria-label={`Fork from ${node.title}`}
                    >
                      <GitFork className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
        )}
      </div>
    </div>
  )
}
