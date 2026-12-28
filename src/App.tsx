import {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AlertTriangle,
  Check,
  Compass,
  Cpu,
  Download,
  GitBranch,
  GitFork,
  Link2,
  LogOut,
  Music,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Star,
  Trash2,
  User,
  Users,
  Volume2,
  X,
} from 'lucide-react'
import type {
  AtlasSummary,
  AuthUser,
  BackendTelemetry,
  PatchCategory,
  PatchRecord,
  SearchPatchResult,
  SimilarPatchResult,
  SynthPatchParams,
  StudioRecord,
} from './types/synth'
import {
  computeAcousticFingerprint,
  computeParamDiff,
  decodeTweaksFromUrlParam,
  encodeTweaksToUrlParam,
  morphPatchParams,
} from './audio/fingerprint'
import { SEED_PATCHES } from './audio/presets'
import { SynthEngine } from './audio/synthEngine'
import type { WavExportMode } from './audio/exporters'
import {
  createRootPatchRpc,
  createStudioRpc,
  deleteOwnPatch,
  deleteStudio,
  fetchAtlasSummary,
  fetchCurrentUser,
  fetchMyStarredIds,
  fetchMyStudios,
  fetchPatches,
  fetchPatchTree,
  fetchSimilarPatches,
  forkPatchRpc,
  getBackendEndpoint,
  getBackendMode,
  joinStudioByCodeRpc,
  leaveStudioRpc,
  recordPatchPlayRpc,
  searchPatchesHybrid,
  signInEmail,
  signOutUser,
  signUpEmail,
  togglePatchStarRpc,
} from './lib/backend'
import { Oscilloscope } from './components/Oscilloscope'
import { TimbreRadar } from './components/TimbreRadar'
import { SynthRack } from './components/SynthRack'
import { MorphDeck } from './components/MorphDeck'
import { StudioSidebar } from './components/StudioSidebar'

// Code-split secondary views & modals to keep initial Studio load snappy
const GenealogyTreeView = lazy(() =>
  import('./components/GenealogyTreeView').then((m) => ({ default: m.GenealogyTreeView }))
)
const TimbreAtlasView = lazy(() =>
  import('./components/TimbreAtlasView').then((m) => ({ default: m.TimbreAtlasView }))
)
const StudiosView = lazy(() =>
  import('./components/StudiosView').then((m) => ({ default: m.StudiosView }))
)
const AuthModal = lazy(() =>
  import('./components/ModalsAndInspector').then((m) => ({ default: m.AuthModal }))
)
const ForkSaveModal = lazy(() =>
  import('./components/ModalsAndInspector').then((m) => ({ default: m.ForkSaveModal }))
)
const Gen3InspectorDrawer = lazy(() =>
  import('./components/ModalsAndInspector').then((m) => ({ default: m.Gen3InspectorDrawer }))
)

type NavTab = 'studio' | 'genealogy' | 'atlas' | 'studios'

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('studio')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authChecked, setAuthChecked] = useState(false)

  // Data state
  const [patches, setPatches] = useState<PatchRecord[]>([])
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true)
  const [activePatchId, setActivePatchId] = useState<string>(SEED_PATCHES[0].id)
  const [baseParams, setBaseParams] = useState<SynthPatchParams>(SEED_PATCHES[0].params)
  const [params, setParams] = useState<SynthPatchParams>(SEED_PATCHES[0].params)
  const [morphTarget, setMorphTarget] = useState<PatchRecord | null>(null)
  const [morphMix, setMorphMix] = useState(0)
  const [groveFilter, setGroveFilter] = useState<'all' | 'mine'>('all')

  const [treePatches, setTreePatches] = useState<PatchRecord[]>([])
  const [similarPatches, setSimilarPatches] = useState<SimilarPatchResult[]>([])
  const [similarError, setSimilarError] = useState<string | null>(null)
  const [searchResults, setSearchResults] = useState<SearchPatchResult[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<PatchCategory | null>(null)
  const [blendAcoustic, setBlendAcoustic] = useState(true)
  const [isSearching, setIsSearching] = useState(false)
  const [isScanningSimilar, setIsScanningSimilar] = useState(false)
  const searchSeqRef = useRef(0)

  const [studios, setStudios] = useState<StudioRecord[]>([])
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set())
  const [summary, setSummary] = useState<AtlasSummary | null>(null)

  // Audio playback & Play Lineage Evolution state
  const engineRef = useRef<SynthEngine | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [liveScopeHold, setLiveScopeHold] = useState(false)
  const scopeHoldTimerRef = useRef<number | null>(null)
  const heldNoteCountRef = useRef(0)
  const [activeStep, setActiveStep] = useState(0)
  const [isEvolving, setIsEvolving] = useState(false)
  const [evolvingPatchId, setEvolvingPatchId] = useState<string | null>(null)
  const [evolutionStepLabel, setEvolutionStepLabel] = useState<string | null>(null)
  const evolutionTimerRef = useRef<number | null>(null)
  const effectiveParamsRef = useRef<SynthPatchParams>(SEED_PATCHES[0].params)

  // UI chrome state
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [forkModalState, setForkModalState] = useState<{
    open: boolean
    mode: 'fork' | 'root'
    defaultStudioId: string | null
  }>({ open: false, mode: 'fork', defaultStudioId: null })
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [copiedShare, setCopiedShare] = useState(false)
  const [exportingWav, setExportingWav] = useState(false)
  const [wavMode, setWavMode] = useState<WavExportMode>('loop')
  const [confirmDeletePatchId, setConfirmDeletePatchId] = useState<string | null>(null)

  const [telemetry, setTelemetry] = useState<BackendTelemetry>({
    mode: getBackendMode(),
    endpoint: getBackendEndpoint(),
    lastRpcName: null,
    lastRpcMs: null,
    rlsRole: 'anon',
    extensions: ['vector', 'ltree', 'pg_trgm'],
  })

  const notify = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    setToast(msg)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 3400)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      if (evolutionTimerRef.current !== null) window.clearInterval(evolutionTimerRef.current)
      if (scopeHoldTimerRef.current !== null) window.clearTimeout(scopeHoldTimerRef.current)
    }
  }, [])

  const pulseLiveScope = useCallback((holdMs: number) => {
    setLiveScopeHold(true)
    if (scopeHoldTimerRef.current !== null) {
      window.clearTimeout(scopeHoldTimerRef.current)
    }
    scopeHoldTimerRef.current = window.setTimeout(() => {
      if (heldNoteCountRef.current <= 0) {
        setLiveScopeHold(false)
      }
      scopeHoldTimerRef.current = null
    }, holdMs)
  }, [])

  const recordTelemetry = useCallback((rpcName: string, durationMs: number) => {
    setTelemetry((prev) => ({
      ...prev,
      lastRpcName: rpcName,
      lastRpcMs: durationMs,
    }))
  }, [])

  const stopEvolution = useCallback((restoreParams = true) => {
    const wasEvolving = evolutionTimerRef.current !== null
    if (evolutionTimerRef.current !== null) {
      window.clearInterval(evolutionTimerRef.current)
      evolutionTimerRef.current = null
    }
    if (wasEvolving && restoreParams) {
      engineRef.current?.updateParams(effectiveParamsRef.current)
    }
    setIsEvolving(false)
    setEvolvingPatchId(null)
    setEvolutionStepLabel(null)
  }, [])

  // Effective live synth params (with optional real-time A/B morphing)
  const effectiveParams = useMemo(() => {
    if (!morphTarget || morphMix <= 0.001) return params
    return morphPatchParams(params, morphTarget.params, morphMix)
  }, [params, morphTarget, morphMix])

  // Defer fingerprint computation so slider drags remain responsive
  const deferredParams = useDeferredValue(effectiveParams)
  const fingerprint = useMemo(
    () => computeAcousticFingerprint(deferredParams),
    [deferredParams]
  )

  const activePatch = useMemo(
    () => patches.find((p) => p.id === activePatchId) ?? patches[0] ?? null,
    [patches, activePatchId]
  )

  const groveOrderedPatches = useMemo(() => {
    const filtered =
      groveFilter === 'mine' && user
        ? patches.filter((p) => p.owner_id === user.id)
        : patches
    return [...filtered].sort((a, b) => a.lineage.localeCompare(b.lineage))
  }, [patches, groveFilter, user])

  const diffFromBase = useMemo(
    () => computeParamDiff(baseParams, effectiveParams),
    [baseParams, effectiveParams]
  )
  const isDirty = diffFromBase.entries.length > 0 || morphMix > 0.01

  // Initialize singleton Web Audio SynthEngine
  useEffect(() => {
    const engine = new SynthEngine(effectiveParams)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    effectiveParamsRef.current = effectiveParams
    engineRef.current?.updateParams(effectiveParams)
  }, [effectiveParams])

  // Bootstrap: check Better Auth session & load patches + summary
  const refreshCatalog = useCallback(
    async (preferPatchId?: string, syncParams = false) => {
      try {
        setLoadError(null)
        const [patchRes, sumRes] = await Promise.all([fetchPatches(), fetchAtlasSummary()])
        recordTelemetry(patchRes.rpcName, patchRes.durationMs)
        setPatches(patchRes.data)
        setSummary(sumRes.data)

        const searchParams = new URLSearchParams(window.location.search)
        const urlSlug = searchParams.get('patch')
        const urlTweaks = searchParams.get('tweaks')
        const target =
          (preferPatchId && patchRes.data.find((p) => p.id === preferPatchId)) ||
          (urlSlug && patchRes.data.find((p) => p.slug === urlSlug)) ||
          patchRes.data.find((p) => p.id === activePatchId) ||
          patchRes.data.find((p) => p.id === SEED_PATCHES[0].id) ||
          patchRes.data[0]

        if (target) {
          setActivePatchId(target.id)
          if (syncParams || (!preferPatchId && urlSlug && target.slug === urlSlug)) {
            const restored = !syncParams ? decodeTweaksFromUrlParam(target.params, urlTweaks) : null
            setBaseParams(target.params)
            setParams(restored ?? target.params)
            setMorphMix(0)
            const url = new URL(window.location.href)
            url.searchParams.set('patch', target.slug)
            if (!restored) url.searchParams.delete('tweaks')
            window.history.replaceState({}, '', url.toString())
          }
          const treeRes = await fetchPatchTree(target.id)
          setTreePatches(treeRes.data)
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load patches from backend.')
      } finally {
        setIsLoadingCatalog(false)
      }
    },
    [activePatchId, recordTelemetry]
  )

  const refreshUserResources = useCallback(async (currentUser: AuthUser | null) => {
    setTelemetry((prev) => ({
      ...prev,
      rlsRole: currentUser ? 'authenticated' : 'anon',
    }))
    if (!currentUser) {
      setStudios([])
      setStarredIds(new Set())
      setGroveFilter('all')
      return
    }
    try {
      const [studiosRes, stars] = await Promise.all([fetchMyStudios(), fetchMyStarredIds()])
      setStudios(studiosRes.data)
      setStarredIds(new Set(stars))
    } catch {
      // Non-fatal
    }
  }, [])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      const u = await fetchCurrentUser()
      if (!mounted) return
      setUser(u)
      setAuthChecked(true)
      await refreshUserResources(u)
      await refreshCatalog()
    })()
    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Query pgvector similar patches whenever active patch or acoustic fingerprint settles
  const runSimilarScan = useCallback(
    async (vec: number[], excludeId: string | null) => {
      setIsScanningSimilar(true)
      setSimilarError(null)
      try {
        const res = await fetchSimilarPatches(vec, excludeId, 5)
        recordTelemetry(res.rpcName, res.durationMs)
        setSimilarPatches(res.data)
      } catch (err) {
        setSimilarError(
          err instanceof Error ? err.message : 'Could not query acoustic sonic neighbors.'
        )
      } finally {
        setIsScanningSimilar(false)
      }
    },
    [recordTelemetry]
  )

  useEffect(() => {
    if (isEvolving) return
    const timer = window.setTimeout(() => {
      void runSimilarScan(fingerprint.vector, isDirty ? null : activePatchId)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [fingerprint.vector, activePatchId, isDirty, isEvolving, runSimilarScan])

  const handleLoadPatch = useCallback(
    async (patch: PatchRecord, switchToStudio = false) => {
      stopEvolution()
      setConfirmDeletePatchId(null)
      setActivePatchId(patch.id)
      setBaseParams(patch.params)
      setParams(patch.params)
      setMorphMix(0)
      if (morphTarget?.id === patch.id) setMorphTarget(null)
      if (switchToStudio) setActiveTab('studio')

      const url = new URL(window.location.href)
      url.searchParams.set('patch', patch.slug)
      url.searchParams.delete('tweaks')
      window.history.replaceState({}, '', url.toString())

      try {
        const treeRes = await fetchPatchTree(patch.id)
        recordTelemetry(treeRes.rpcName, treeRes.durationMs)
        setTreePatches(treeRes.data)
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not refresh genealogy tree.')
      }
    },
    [morphTarget, notify, recordTelemetry, stopEvolution]
  )

  // Isolated one-shot audition — never mutates live SynthRack params or FX convolver
  const handleAuditionPatch = useCallback(
    (patch: PatchRecord) => {
      engineRef.current?.auditionSnapshot(patch.params)
      pulseLiveScope(Math.ceil((patch.params.ampAttack + patch.params.ampRelease + 1.4) * 1000))
      void recordPatchPlayRpc(patch.id)
    },
    [pulseLiveScope]
  )

  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    if (isPlaying) {
      stopEvolution()
      engine.stopSequencer()
      setIsPlaying(false)
    } else {
      engine.updateParams(effectiveParams)
      engine.startSequencer((step) => setActiveStep(step))
      setIsPlaying(true)
      if (activePatch) void recordPatchPlayRpc(activePatch.id)
    }
  }, [activePatch, effectiveParams, isPlaying, stopEvolution])

  // Play Lineage Evolution: morph audio smoothly across G0 -> G1 -> G2 without burning off-tab React DSP probes
  const handlePlayEvolution = useCallback(
    (branch: PatchRecord[]) => {
      if (branch.length < 2) return
      stopEvolution()
      const engine = engineRef.current
      if (!engine) return

      const stepDurationMs = 3400
      const totalSegments = branch.length - 1
      const totalDurationMs = totalSegments * stepDurationMs
      const startTime = performance.now()

      setActivePatchId(branch[0].id)
      setBaseParams(branch[0].params)
      setParams(branch[0].params)
      setMorphTarget(branch[1])
      setMorphMix(0)
      setIsEvolving(true)
      setEvolvingPatchId(branch[0].id)
      setEvolutionStepLabel(`G${branch[0].generation} → G${branch[1].generation} · 0%`)

      engine.updateParams(branch[0].params)
      if (!isPlaying) {
        engine.startSequencer((step) => setActiveStep(step))
        setIsPlaying(true)
      }

      let lastPctLabel = ''
      evolutionTimerRef.current = window.setInterval(() => {
        const elapsed = performance.now() - startTime
        if (elapsed >= totalDurationMs) {
          const finalNode = branch[branch.length - 1]
          setActivePatchId(finalNode.id)
          setBaseParams(finalNode.params)
          setParams(finalNode.params)
          setMorphTarget(null)
          setMorphMix(0)
          engineRef.current?.updateParams(finalNode.params)
          stopEvolution(false)
          notify(
            `Lineage evolution complete: arrived at "${finalNode.title}" (G${finalNode.generation})`
          )
          return
        }

        const segFloat = elapsed / stepDurationMs
        const segIdx = Math.min(totalSegments - 1, Math.floor(segFloat))
        const localT = segFloat - segIdx
        const fromNode = branch[segIdx]
        const toNode = branch[segIdx + 1]
        const blended = morphPatchParams(fromNode.params, toNode.params, localT)

        // Drive live Web Audio engine smoothly at 65ms without triggering 15Hz React fingerprint recomputes
        engineRef.current?.updateParams(blended)
        const pctStep = Math.round((localT * 100) / 5) * 5
        const nextLabel = `G${fromNode.generation} → G${toNode.generation} · ${pctStep}%`
        if (nextLabel !== lastPctLabel) {
          lastPctLabel = nextLabel
          setEvolvingPatchId(localT < 0.5 ? fromNode.id : toNode.id)
          setEvolutionStepLabel(nextLabel)
        }
      }, 65)
    },
    [isPlaying, notify, stopEvolution]
  )

  const anyDialogOpen = authModalOpen || forkModalState.open || inspectorOpen

  // Spacebar transport shortcut (ignored inside form controls, buttons, or open dialogs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (anyDialogOpen) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        target?.isContentEditable
      ) {
        return
      }
      e.preventDefault()
      handleTogglePlay()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [anyDialogOpen, handleTogglePlay])

  const handleAuditionActive = () => {
    engineRef.current?.updateParams(effectiveParams)
    engineRef.current?.auditionChord()
    pulseLiveScope(Math.ceil((effectiveParams.ampAttack + effectiveParams.ampRelease + 1.6) * 1000))
    if (activePatch) void recordPatchPlayRpc(activePatch.id)
  }

  const handleSetMorphTarget = (patch: PatchRecord) => {
    stopEvolution()
    setMorphTarget(patch)
    setMorphMix(0.5)
    setActiveTab('studio')
    notify(`Morph B set to "${patch.title}" — drag the A/B Morph fader!`)
  }

  const handleFreezeMorph = () => {
    if (!morphTarget) return
    const frozen = morphPatchParams(params, morphTarget.params, morphMix)
    setParams(frozen)
    setMorphMix(0)
    notify(`Froze ${Math.round(morphMix * 100)}% blend into live knobs!`)
  }

  const handleResetTweaks = () => {
    stopEvolution()
    setParams(baseParams)
    setMorphMix(0)
    notify('Restored original patch parameters.')
  }

  const handleStarActive = async () => {
    if (!activePatch) return
    if (!user) {
      setAuthModalOpen(true)
      notify('Sign in to star and bookmark patches.')
      return
    }
    try {
      const res = await togglePatchStarRpc(activePatch.id)
      recordTelemetry(res.rpcName, res.durationMs)
      setStarredIds((prev) => {
        const next = new Set(prev)
        if (res.data.starred) next.add(activePatch.id)
        else next.delete(activePatch.id)
        return next
      })
      setPatches((prev) =>
        prev.map((p) =>
          p.id === activePatch.id ? { ...p, star_count: res.data.star_count } : p
        )
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update star.')
    }
  }

  const handleOpenForkModal = (mode: 'fork' | 'root', defaultStudioId: string | null = null) => {
    if (!user) {
      setAuthModalOpen(true)
      notify('Create a free account (or click Quick Fill) to fork into PostgreSQL ltree.')
      return
    }
    setForkModalState({ open: true, mode, defaultStudioId })
  }

  const handleCommitPatch = async (payload: {
    mode: 'fork' | 'root'
    title: string
    description: string
    category: PatchCategory
    tags: string[]
    isPublic: boolean
    studioId: string | null
  }) => {
    if (!user) return
    stopEvolution()
    const finalParams = effectiveParams
    const fp = computeAcousticFingerprint(finalParams)

    let saved: PatchRecord
    if (payload.mode === 'fork' && activePatch) {
      const diff = computeParamDiff(activePatch.params, finalParams).json
      const res = await forkPatchRpc({
        parentId: activePatch.id,
        title: payload.title,
        description: payload.description,
        category: payload.category,
        tags: payload.tags,
        authorName: user.name,
        params: finalParams,
        paramDiff: diff,
        acousticVector: fp.vector,
        timbreAxes: fp.axes,
        isPublic: payload.isPublic,
        studioId: payload.studioId,
      })
      recordTelemetry(res.rpcName, res.durationMs)
      saved = res.data
    } else {
      const res = await createRootPatchRpc({
        title: payload.title,
        description: payload.description,
        category: payload.category,
        tags: payload.tags,
        authorName: user.name,
        params: finalParams,
        acousticVector: fp.vector,
        timbreAxes: fp.axes,
        isPublic: payload.isPublic,
        studioId: payload.studioId,
      })
      recordTelemetry(res.rpcName, res.durationMs)
      saved = res.data
    }

    setBaseParams(saved.params)
    setParams(saved.params)
    setMorphMix(0)
    const url = new URL(window.location.href)
    url.searchParams.set('patch', saved.slug)
    window.history.replaceState({}, '', url.toString())

    await refreshCatalog(saved.id)
    notify(
      payload.mode === 'fork'
        ? `Forked "${saved.title}" into ltree generation G${saved.generation}!`
        : `Planted new root SoundTree "${saved.title}"!`
    )
  }

  const handleDeleteOwnPatch = async () => {
    if (!activePatch || !user || activePatch.owner_id !== user.id || activePatch.is_system) return
    if (confirmDeletePatchId !== activePatch.id) {
      setConfirmDeletePatchId(activePatch.id)
      return
    }
    try {
      const res = await deleteOwnPatch(activePatch.id)
      recordTelemetry(res.rpcName, res.durationMs)
      setConfirmDeletePatchId(null)
      if (res.data) {
        const fallbackId = activePatch.parent_id ?? SEED_PATCHES[0].id
        notify(`Deleted "${activePatch.title}".`)
        await refreshCatalog(fallbackId, true)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete refused by RLS.')
    }
  }

  const handleRunSearch = useCallback(async () => {
    const reqId = ++searchSeqRef.current
    setIsSearching(true)
    try {
      const res = await searchPatchesHybrid(
        searchQuery,
        blendAcoustic ? fingerprint.vector : null,
        selectedCategory,
        30
      )
      if (reqId !== searchSeqRef.current) return
      recordTelemetry(res.rpcName, res.durationMs)
      setSearchResults(res.data)
    } catch (err) {
      if (reqId === searchSeqRef.current) {
        notify(err instanceof Error ? err.message : 'Search failed.')
      }
    } finally {
      if (reqId === searchSeqRef.current) {
        setIsSearching(false)
      }
    }
  }, [searchQuery, blendAcoustic, fingerprint.vector, selectedCategory, recordTelemetry, notify])

  useEffect(() => {
    if (activeTab !== 'atlas') return
    const timer = window.setTimeout(() => {
      void handleRunSearch()
    }, 220)
    return () => window.clearTimeout(timer)
  }, [activeTab, searchQuery, selectedCategory, blendAcoustic, handleRunSearch])

  const handleExportWav = async () => {
    setExportingWav(true)
    try {
      const { renderPatchWav, triggerFileDownload } = await import('./audio/exporters')
      const wav = await renderPatchWav(effectiveParams, wavMode)
      const slug = activePatch?.slug ?? 'synthgrove-patch'
      const suffix = wavMode === 'oneshot' ? '-oneshot' : ''
      triggerFileDownload(wav, `${slug}${suffix}.wav`, 'audio/wav')
      notify(
        `Exported 16-bit stereo ${wavMode === 'oneshot' ? '1-shot' : 'loop'} WAV (${Math.round(wav.byteLength / 1024)} KB)`
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : 'WAV export failed in this browser.')
    } finally {
      setExportingWav(false)
    }
  }

  const handleExportMidi = async () => {
    try {
      const { encodePatchMidi, triggerFileDownload } = await import('./audio/exporters')
      const midi = encodePatchMidi(effectiveParams, activePatch?.title ?? 'SynthGrove')
      const slug = activePatch?.slug ?? 'synthgrove-patch'
      triggerFileDownload(midi, `${slug}.mid`, 'audio/midi')
      notify(`Exported Standard MIDI clip (${midi.byteLength} bytes)`)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'MIDI export failed.')
    }
  }

  const handleCopyShareLink = async () => {
    const url = new URL(window.location.href)
    if (activePatch) url.searchParams.set('patch', activePatch.slug)
    const encoded = isDirty ? encodeTweaksToUrlParam(baseParams, effectiveParams) : null
    if (encoded) url.searchParams.set('tweaks', encoded)
    else url.searchParams.delete('tweaks')
    const shareHref = url.toString()
    window.history.replaceState({}, '', shareHref)
    try {
      await navigator.clipboard.writeText(shareHref)
      setCopiedShare(true)
      notify(
        encoded
          ? 'Copied editable patch URL with your live tweaks!'
          : 'Copied direct patch URL to clipboard!'
      )
      window.setTimeout(() => setCopiedShare(false), 1800)
    } catch {
      notify(`Share URL: ${shareHref}`)
    }
  }

  const handleSignIn = async (email: string, password: string) => {
    const res = await signInEmail(email, password)
    if (res.error) return res.error
    setUser(res.user)
    await refreshUserResources(res.user)
    await refreshCatalog(activePatchId)
    notify(`Signed in as ${res.user?.name ?? email}`)
    return null
  }

  const handleSignUp = async (email: string, password: string, name: string) => {
    const res = await signUpEmail(email, password, name)
    if (res.error) return res.error
    setUser(res.user)
    await refreshUserResources(res.user)
    await refreshCatalog(activePatchId)
    notify(`Welcome to SynthGrove, ${res.user?.name ?? name}!`)
    return null
  }

  const handleSignOut = async () => {
    await signOutUser()
    setUser(null)
    await refreshUserResources(null)
    await refreshCatalog()
    notify('Signed out — switched back to PostgreSQL anon role.')
  }

  const handleCreateStudio = async (name: string, description: string) => {
    if (!user) return
    const res = await createStudioRpc(name, description, user.name)
    recordTelemetry(res.rpcName, res.durationMs)
    await refreshUserResources(user)
    notify(`Created private studio "${res.data.name}" (${res.data.invite_code})`)
  }

  const handleJoinStudio = async (inviteCode: string) => {
    if (!user) return
    const res = await joinStudioByCodeRpc(inviteCode, user.name)
    recordTelemetry(res.rpcName, res.durationMs)
    await refreshUserResources(user)
    await refreshCatalog(activePatchId)
    notify(`Joined private studio "${res.data.name}"!`)
  }

  const handleLeaveStudio = async (studio: StudioRecord) => {
    if (!user) return
    const res = await leaveStudioRpc(studio.id)
    recordTelemetry(res.rpcName, res.durationMs)
    await refreshUserResources(user)
    await refreshCatalog()
    notify(`Left studio "${studio.name}".`)
  }

  const handleDeleteStudio = async (studio: StudioRecord) => {
    if (!user) return
    const res = await deleteStudio(studio.id)
    recordTelemetry(res.rpcName, res.durationMs)
    await refreshUserResources(user)
    await refreshCatalog()
    notify(`Deleted studio "${studio.name}".`)
  }

  const isOffline = telemetry.mode === 'offline-preview'
  const isStarred = activePatch ? starredIds.has(activePatch.id) : false
  const canDeleteActive = Boolean(
    user && activePatch && activePatch.owner_id === user.id && !activePatch.is_system
  )

  const footerBackendLabel =
    telemetry.mode === 'amplify-cloud'
      ? 'PostgreSQL 17 · pgvector · ltree · pg_trgm · Better Auth · RLS'
      : telemetry.mode === 'local-pglite'
        ? 'Local PGlite PG19 Mirror (Cloud: PostgreSQL 17) · pgvector · ltree · pg_trgm · RLS'
        : 'Offline In-Memory Preview · Browser Web Audio DSP'

  return (
    <div className="min-h-screen flex flex-col bg-[#0e0c0a] text-[#f3ece0]">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-[#f0a84b] focus:text-[#0e0c0a] focus:font-semibold focus:text-xs"
      >
        Skip to studio workspace
      </a>

      {/* STUDIO TOP NAVIGATION */}
      <header className="sticky top-0 z-30 border-b border-[#f0a84b]/15 bg-[#0e0c0a]/92 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-15 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className="flex items-center gap-2.5 group"
            >
              <img src="/favicon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
              <div className="text-left">
                <div className="font-serif-display text-xl sm:text-2xl leading-none tracking-tight text-[#fff6e5] group-hover:text-[#f0a84b] transition">
                  SynthGrove
                </div>
                <div className="hidden sm:block font-mono-tech text-[10px] uppercase tracking-widest text-ink-muted">
                  Living Synth Genealogy · Amplify Gen 3
                </div>
              </div>
            </button>
          </div>

          <nav
            className="hidden md:flex items-center gap-1 rounded-xl bg-panel p-1 border border-white/8"
            aria-label="Primary studio sections"
          >
            {(
              [
                { id: 'studio', label: 'Studio', icon: Sliders },
                { id: 'genealogy', label: 'Patch Tree', icon: GitBranch },
                { id: 'atlas', label: 'Timbre Atlas', icon: Compass },
                { id: 'studios', label: 'Studios', icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    active
                      ? 'bg-[#f0a84b] text-[#0e0c0a] shadow-sm'
                      : 'text-ink-secondary hover:text-[#fff6e5] hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              aria-label="Inspect AWS Amplify Gen 3 architecture and backend telemetry"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#58d68d]/30 bg-[#58d68d]/10 hover:bg-[#58d68d]/18 text-[#7be2a5] font-mono-tech text-[11px] transition"
              title="Inspect AWS Amplify Gen 3 telemetry and stack footprint"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Gen 3</span>
              {telemetry.lastRpcMs !== null && telemetry.lastRpcMs < 1500 && (
                <span className="hidden lg:inline text-[10px] text-[#58d68d]/85 tabular-nums">
                  {telemetry.lastRpcMs}ms
                </span>
              )}
            </button>

            {!authChecked ? (
              <span className="font-mono-tech text-[11px] text-ink-muted px-2">…</span>
            ) : user ? (
              <div className="flex items-center gap-1.5">
                <span
                  title={user.name}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 border border-white/10 text-xs text-[#f3ece0]"
                >
                  <User className="w-3.5 h-3.5 text-[#f0a84b] shrink-0" />
                  <span className="max-w-[160px] truncate">{user.name}</span>
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-ink-secondary hover:text-[#fff6e5] transition"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-xs transition whitespace-nowrap"
              >
                Sign In / Join
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Bar */}
        <nav
          className="flex md:hidden border-t border-white/6 bg-[#13100d] px-2 py-1.5 gap-1"
          aria-label="Mobile studio sections"
        >
          {(
            [
              { id: 'studio', label: 'Studio', icon: Sliders },
              { id: 'genealogy', label: 'Tree', icon: GitBranch },
              { id: 'atlas', label: 'Atlas', icon: Compass },
              { id: 'studios', label: 'Studios', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold ${
                  active ? 'bg-[#f0a84b] text-[#0e0c0a]' : 'text-ink-secondary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </header>

      {/* MAIN WORKSPACE */}
      <main
        id="main-workspace"
        className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4"
      >
        {isOffline && (
          <div className="rounded-xl border border-[#f0a84b]/35 bg-[#f0a84b]/10 px-4 py-2.5 text-xs text-[#f6c177] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Offline In-Memory Preview:</strong> No live Amplify backend URL is configured
              in this build — synth DSP, WAV/MIDI export, and local cosine similarity work offline,
              while cloud persistence and RLS require a connected Amplify Gen 3 backend.
            </span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-[#e07a5f]/50 bg-[#e07a5f]/15 px-4 py-3 text-sm text-[#ffd5ca] flex items-center justify-between gap-3"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void refreshCatalog()}
              className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-mono-tech shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* STUDIO TAB */}
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className="xl:col-span-8 space-y-3.5">
              {/* Active Patch Banner */}
              <section className="rounded-xl border border-[#f0a84b]/22 bg-panel p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono-tech text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-[#58d68d]/15 text-[#58d68d]">
                        G{activePatch?.generation ?? 0}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/6 text-[#f0a84b] uppercase">
                        {activePatch?.category ?? 'synth'}
                      </span>
                      {activePatch?.is_system && (
                        <span className="px-2 py-0.5 rounded bg-white/6 text-ink-secondary">
                          STARTER SEED
                        </span>
                      )}
                      {activePatch && !activePatch.is_public && (
                        <span className="px-2 py-0.5 rounded bg-[#67c8e5]/15 text-[#67c8e5]">
                          PRIVATE RLS
                        </span>
                      )}
                      {isDirty && (
                        <span className="px-2 py-0.5 rounded bg-[#e07a5f]/25 text-[#ffbfa9]">
                          UNSAVED TWEAKS ({diffFromBase.entries.length})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab('genealogy')}
                        className="text-ink-muted hover:text-[#58d68d] truncate max-w-[260px] transition"
                        title="Open full ltree genealogy tree"
                      >
                        {activePatch?.lineage ?? 'analog_horizon'}
                      </button>
                    </div>

                    <h1 className="font-serif-display text-3xl sm:text-4xl text-[#fff6e5] leading-tight mt-1">
                      {activePatch?.title ?? 'Analog Horizon'}
                    </h1>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      by{' '}
                      <strong className="text-[#e8ded0]">
                        {activePatch?.author_name ?? 'Maya Chen'}
                      </strong>
                      {' — '}
                      {activePatch?.description}
                    </p>
                  </div>

                  {/* Primary Transport & Fork Actions */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition ${
                        isPlaying
                          ? 'bg-[#e07a5f] hover:bg-[#eb896e] text-[#0e0c0a]'
                          : 'bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a]'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Stop Groove</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play Groove</span>
                        </>
                      )}
                      <kbd className="hidden sm:inline-block font-mono-tech text-[10px] px-1.5 py-0.5 rounded bg-black/20 text-[#0e0c0a]/80">
                        Space
                      </kbd>
                    </button>

                    <button
                      type="button"
                      onClick={handleAuditionActive}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-[#f3ece0] transition"
                      title="Play a quick preview chord"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-[#f0a84b]" />
                      Chord
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenForkModal('fork')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#58d68d]/18 hover:bg-[#58d68d]/30 border border-[#58d68d]/40 text-[#7be2a5] font-semibold text-xs transition"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      Fork into Tree
                    </button>
                  </div>
                </div>

                {/* Secondary Action Strip: Star, WAV (Loop / 1-Shot), MIDI, Share, Reset, Delete */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/6">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={isStarred}
                      aria-label={isStarred ? 'Remove star from patch' : 'Star this patch'}
                      onClick={handleStarActive}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono-tech transition ${
                        isStarred
                          ? 'border-[#f0a84b] bg-[#f0a84b]/20 text-[#f6c177]'
                          : 'border-white/10 bg-white/4 text-ink-secondary hover:text-[#fff6e5]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-current' : ''}`} />
                      {activePatch?.star_count ?? 0}
                    </button>

                    <div className="inline-flex items-center rounded-md bg-white/5 border border-white/8 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => void handleExportWav()}
                        disabled={exportingWav}
                        className="inline-flex items-center gap-1 px-2.5 py-1 hover:bg-white/10 text-[11px] font-mono-tech text-[#d8ccbc] transition disabled:opacity-60"
                      >
                        <Download className="w-3 h-3 text-[#f0a84b]" />
                        {exportingWav ? 'Rendering…' : 'Export WAV'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWavMode((m) => (m === 'loop' ? 'oneshot' : 'loop'))}
                        title="Switch WAV export between full 16-step groove loop and single sustained root note (1-Shot)"
                        aria-label={`WAV export mode: ${wavMode === 'loop' ? 'Loop' : '1-Shot'}. Click to toggle.`}
                        className="px-2 py-1 border-l border-white/10 hover:bg-white/10 text-[10px] font-mono-tech text-[#f6c177] transition"
                      >
                        {wavMode === 'loop' ? 'Loop' : '1-Shot'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleExportMidi()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-mono-tech text-[#d8ccbc] transition"
                    >
                      <Music className="w-3 h-3 text-[#67c8e5]" />
                      Export MIDI
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-mono-tech text-[#d8ccbc] transition"
                    >
                      {copiedShare ? (
                        <Check className="w-3 h-3 text-[#58d68d]" />
                      ) : (
                        <Link2 className="w-3 h-3 text-[#58d68d]" />
                      )}
                      Share URL
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isDirty && (
                      <button
                        type="button"
                        onClick={handleResetTweaks}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-mono-tech text-ink-secondary"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset Tweaks
                      </button>
                    )}
                    {canDeleteActive && activePatch && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteOwnPatch()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono-tech transition ${
                          confirmDeletePatchId === activePatch.id
                            ? 'bg-[#e07a5f] text-[#0e0c0a] font-semibold'
                            : 'bg-[#e07a5f]/15 hover:bg-[#e07a5f]/28 text-[#ffbfa9]'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        {confirmDeletePatchId === activePatch.id ? 'Confirm Delete?' : 'Delete Mine'}
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Scope + 6-Axis Timbre Radar Row */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 flex flex-col gap-3">
                  <Oscilloscope
                    analyser={engineRef.current?.getAnalyser() ?? null}
                    isPlaying={isPlaying || liveScopeHold}
                    previewWave={fingerprint.previewWave}
                    previewSpectrum={fingerprint.previewSpectrum}
                    spectralCentroidHz={fingerprint.spectralCentroidHz}
                    computeMs={fingerprint.computeMs}
                  />

                  <MorphDeck
                    patches={patches}
                    activePatchId={activePatchId}
                    morphTarget={morphTarget}
                    morphMix={morphMix}
                    onSelectTarget={(found) => {
                      stopEvolution()
                      setMorphTarget(found)
                      if (found && morphMix === 0) setMorphMix(0.5)
                      if (!found) setMorphMix(0)
                    }}
                    onChangeMix={(mix) => {
                      stopEvolution()
                      setMorphMix(mix)
                    }}
                    onFreezeMorph={handleFreezeMorph}
                  />
                </div>

                <div className="md:col-span-4">
                  <TimbreRadar
                    axes={fingerprint.axes}
                    compareAxes={morphTarget?.timbre_axes ?? null}
                    compareLabel={morphTarget?.title ?? null}
                    vector={fingerprint.vector}
                  />
                </div>
              </div>

              {/* Tactile 3-Module Synth Rack + 16-Step Sequencer + Keyboard */}
              <SynthRack
                params={effectiveParams}
                baseParams={baseParams}
                onChange={(next) => {
                  stopEvolution()
                  if (morphMix > 0.01) setMorphMix(0)
                  setParams(next)
                }}
                onNoteOn={(midi) => {
                  heldNoteCountRef.current += 1
                  engineRef.current?.noteOn(midi, 0.88)
                  pulseLiveScope(Math.ceil((effectiveParams.ampRelease + 2.2) * 1000))
                }}
                onNoteOff={(midi) => {
                  heldNoteCountRef.current = Math.max(0, heldNoteCountRef.current - 1)
                  engineRef.current?.noteOff(midi)
                  pulseLiveScope(Math.ceil((effectiveParams.ampRelease + 0.8) * 1000))
                }}
                activeStep={activeStep}
                isPlaying={isPlaying}
                keyboardDisabled={anyDialogOpen}
              />
            </div>

            <StudioSidebar
              isOffline={isOffline}
              user={user}
              patches={patches}
              groveOrderedPatches={groveOrderedPatches}
              activePatchId={activePatchId}
              groveFilter={groveFilter}
              onChangeGroveFilter={setGroveFilter}
              isLoadingCatalog={isLoadingCatalog}
              similarPatches={similarPatches}
              similarError={similarError}
              isScanningSimilar={isScanningSimilar}
              onRescanSimilar={() =>
                void runSimilarScan(fingerprint.vector, isDirty ? null : activePatchId)
              }
              onLoadPatch={(p) => void handleLoadPatch(p)}
              onAuditionPatch={handleAuditionPatch}
              onSetMorphTarget={handleSetMorphTarget}
              onOpenTreeTab={() => setActiveTab('genealogy')}
            />
          </div>
        )}

        {/* SECONDARY VIEWS (CODE-SPLIT) */}
        {activeTab !== 'studio' && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-white/10 bg-panel p-10 text-center font-mono-tech text-xs text-ink-secondary">
                Loading studio module…
              </div>
            }
          >
            {activeTab === 'genealogy' && (
              <GenealogyTreeView
                allPatches={patches}
                treePatches={treePatches}
                activePatchId={activePatchId}
                morphTargetId={morphTarget?.id ?? null}
                isEvolving={isEvolving}
                evolvingPatchId={evolvingPatchId}
                evolutionStepLabel={evolutionStepLabel}
                onPlayEvolution={handlePlayEvolution}
                onStopEvolution={stopEvolution}
                onSelectRoot={(root) => void handleLoadPatch(root, false)}
                onLoadPatch={(p) => void handleLoadPatch(p, true)}
                onAuditionPatch={handleAuditionPatch}
                onSetMorphTarget={handleSetMorphTarget}
                onForkFrom={(p) => {
                  void handleLoadPatch(p, false)
                  handleOpenForkModal('fork')
                }}
              />
            )}

            {activeTab === 'atlas' && (
              <TimbreAtlasView
                isOffline={isOffline}
                allPatches={patches}
                liveAxes={fingerprint.axes}
                similarPatches={similarPatches}
                searchResults={searchResults}
                searchQuery={searchQuery}
                selectedCategory={selectedCategory}
                blendAcoustic={blendAcoustic}
                isSearching={isSearching}
                onSearchChange={setSearchQuery}
                onCategoryChange={setSelectedCategory}
                onBlendToggle={setBlendAcoustic}
                onRunSearch={() => void handleRunSearch()}
                onLoadPatch={(p) => void handleLoadPatch(p, true)}
                onAuditionPatch={handleAuditionPatch}
                onSetMorphTarget={handleSetMorphTarget}
              />
            )}

            {activeTab === 'studios' && (
              <StudiosView
                user={user}
                studios={studios}
                allPatches={patches}
                onOpenAuth={() => setAuthModalOpen(true)}
                onCreateStudio={handleCreateStudio}
                onJoinStudio={handleJoinStudio}
                onLeaveStudio={handleLeaveStudio}
                onDeleteStudio={handleDeleteStudio}
                onLoadPatch={(p) => void handleLoadPatch(p, true)}
                onAuditionPatch={handleAuditionPatch}
                onOpenSaveToStudio={(studioId) => handleOpenForkModal('fork', studioId)}
                onNotify={notify}
              />
            )}
          </Suspense>
        )}
      </main>

      {/* MODE-AWARE FOOTER */}
      <footer className="border-t border-white/6 mt-8 py-3 px-5 text-center font-mono-tech text-[10px] text-ink-muted">
        SynthGrove · Built with AWS Amplify Gen 3 ({footerBackendLabel}) · On-Device Web Audio DSP
      </footer>

      {/* TOAST NOTIFICATION (compact bottom-right pill — zero occlusion of ADSR, headers, or centered footer) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-xs rounded-xl border border-[#f0a84b]/45 bg-[#1d1812]/96 backdrop-blur-md pl-3.5 pr-2 py-2 text-xs font-medium text-[#fff6e5] shadow-2xl flex items-center gap-2"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded text-ink-secondary hover:text-[#fff6e5] hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* LAZY-LOADED MODALS & INSPECTOR */}
      {anyDialogOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onSignIn={handleSignIn}
            onSignUp={handleSignUp}
          />

          <ForkSaveModal
            key={`${forkModalState.open}-${activePatchId}-${forkModalState.defaultStudioId}`}
            open={forkModalState.open}
            mode={forkModalState.mode}
            parentPatch={activePatch}
            diffEntries={diffFromBase.entries}
            studios={studios}
            defaultStudioId={forkModalState.defaultStudioId}
            onClose={() => setForkModalState((s) => ({ ...s, open: false }))}
            onSubmit={handleCommitPatch}
          />

          <Gen3InspectorDrawer
            open={inspectorOpen}
            onClose={() => setInspectorOpen(false)}
            telemetry={telemetry}
            summary={summary}
            activePatch={activePatch}
            liveVector={fingerprint.vector}
            vectorComputeMs={fingerprint.computeMs}
          />
        </Suspense>
      )}
    </div>
  )
}
