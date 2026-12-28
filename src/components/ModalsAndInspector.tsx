import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Cpu,
  Database,
  GitFork,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type {
  AtlasSummary,
  BackendTelemetry,
  ParamDiffEntry,
  PatchCategory,
  PatchRecord,
  StudioRecord,
} from '../types/synth'

// ---------------------------------------------------------------------------
// SHARED ACCESSIBLE DIALOG SHELL (Escape, Backdrop Click, Focus Trap & Restore)
// ---------------------------------------------------------------------------
function DialogShell({
  open,
  onClose,
  ariaLabel,
  align = 'center',
  children,
}: {
  open: boolean
  onClose: () => void
  ariaLabel: string
  align?: 'center' | 'right'
  children: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusFirst = () => {
      const root = containerRef.current
      if (!root) return
      const focusable = root.querySelectorAll<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      ;(focusable[0] ?? root).focus()
    }
    const rafId = window.requestAnimationFrame(focusFirst)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key === 'Tab' && containerRef.current) {
        const focusable = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(rafId)
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
      previousFocus?.focus?.()
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className={
        align === 'right'
          ? 'fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end'
          : 'fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4'
      }
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={containerRef} tabIndex={-1} className="contents">
        {children}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 1. AUTH MODAL (AWS Amplify Gen 3 Better Auth)
// ---------------------------------------------------------------------------
interface AuthModalProps {
  open: boolean
  onClose: () => void
  onSignIn: (email: string, password: string) => Promise<string | null>
  onSignUp: (email: string, password: string, name: string) => Promise<string | null>
}

export function AuthModal({ open, onClose, onSignIn, onSignUp }: AuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fillQuickJudgeAccount = () => {
    const suffix = Math.floor(1000 + Math.random() * 9000)
    setMode('signup')
    setName(`Judge Synthist ${suffix}`)
    setEmail(`judge.${suffix}@synthgrove.dev`)
    setPassword(`SynthGrove#${suffix}!`)
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err =
      mode === 'signup'
        ? await onSignUp(email.trim(), password, name.trim() || email.split('@')[0])
        : await onSignIn(email.trim(), password)
    setBusy(false)
    if (err) {
      setError(err)
    } else {
      onClose()
    }
  }

  return (
    <DialogShell open={open} onClose={onClose} ariaLabel="Sign in or create account">
      <div className="w-full max-w-md rounded-2xl border border-[#f0a84b]/25 bg-[#17130f] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#58d68d] uppercase">
              <KeyRound className="w-3 h-3" />
              Amplify Gen 3 · Managed Better Auth
            </div>
            <h2 className="font-serif-display text-2xl text-[#fff6e5] mt-0.5">
              {mode === 'signup' ? 'Join the SynthGrove' : 'Welcome back to the Studio'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#b5a898] hover:text-[#fff6e5] hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-[#100d0a] p-1 text-xs font-medium">
          <button
            type="button"
            aria-pressed={mode === 'signup'}
            onClick={() => {
              setMode('signup')
              setError(null)
            }}
            className={`py-1.5 rounded-md transition ${
              mode === 'signup' ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold' : 'text-[#b5a898]'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            aria-pressed={mode === 'signin'}
            onClick={() => {
              setMode('signin')
              setError(null)
            }}
            className={`py-1.5 rounded-md transition ${
              mode === 'signin' ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold' : 'text-[#b5a898]'
            }`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#e07a5f]/50 bg-[#e07a5f]/15 px-3 py-2 text-xs text-[#ffd5ca]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <label className="block space-y-1">
              <span className="text-xs text-[#c5b9aa]">Creator Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maya Chen"
                className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
              />
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-xs text-[#c5b9aa]">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.dev"
              className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#c5b9aa]">Password (8+ characters)</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-sm transition disabled:opacity-60"
          >
            {busy
              ? 'Authenticating…'
              : mode === 'signup'
                ? 'Create Account & Unlock Forking'
                : 'Sign In'}
          </button>
        </form>

        <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#9a8d7e]">
            Want to try forking quickly? Auto-fill a disposable demo account:
          </span>
          <button
            type="button"
            onClick={fillQuickJudgeAccount}
            className="shrink-0 px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/14 font-mono-tech text-[10px] text-[#67c8e5] transition"
          >
            Quick Fill
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

// ---------------------------------------------------------------------------
// 2. FORK / SAVE PATCH MODAL
// ---------------------------------------------------------------------------
interface ForkSaveModalProps {
  open: boolean
  mode: 'fork' | 'root'
  parentPatch: PatchRecord | null
  diffEntries: ParamDiffEntry[]
  studios: StudioRecord[]
  defaultStudioId: string | null
  onClose: () => void
  onSubmit: (payload: {
    mode: 'fork' | 'root'
    title: string
    description: string
    category: PatchCategory
    tags: string[]
    isPublic: boolean
    studioId: string | null
  }) => Promise<void>
}

export function ForkSaveModal({
  open,
  mode,
  parentPatch,
  diffEntries,
  studios,
  defaultStudioId,
  onClose,
  onSubmit,
}: ForkSaveModalProps) {
  const parentIsPrivate = Boolean(parentPatch && !parentPatch.is_public)
  const [saveMode, setSaveMode] = useState<'fork' | 'root'>(mode)
  const [title, setTitle] = useState(
    parentPatch && mode === 'fork' ? `${parentPatch.title} Remix` : ''
  )
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<PatchCategory>(parentPatch?.category ?? 'lead')
  const [tagsText, setTagsText] = useState(parentPatch?.tags.slice(0, 3).join(', ') ?? 'synth, custom')
  const [visibility, setVisibility] = useState<'public' | 'private' | 'studio'>(
    defaultStudioId
      ? 'studio'
      : mode === 'fork' && parentIsPrivate
        ? parentPatch?.studio_id
          ? 'studio'
          : 'private'
        : 'public'
  )
  const [studioId, setStudioId] = useState<string>(
    defaultStudioId ?? parentPatch?.studio_id ?? studios[0]?.id ?? ''
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const disallowPublicFork = saveMode === 'fork' && parentIsPrivate

  // Match PostgreSQL slugify_ltree_label (`left(v_clean, 24)`)
  const slugPreview = (title || 'new_patch')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24)
  const ltreePreview =
    saveMode === 'fork' && parentPatch
      ? `${parentPatch.lineage}.${slugPreview || 'fork'}_xxxxxx`
      : `${slugPreview || 'root'}_xxxxxx`

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (title.trim().length < 2) {
      setError('Give your patch a title (at least 2 characters).')
      return
    }
    if (disallowPublicFork && visibility === 'public') {
      setError('Private or studio parents cannot be forked publicly. Choose Private or Studio.')
      return
    }
    if (visibility === 'studio' && !studioId) {
      setError('Select a studio or switch visibility to Public / Private Draft.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 8)
      await onSubmit({
        mode: saveMode,
        title: title.trim(),
        description: description.trim(),
        category,
        tags,
        isPublic: visibility === 'public',
        studioId: visibility === 'studio' ? studioId : null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save patch.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogShell open={open} onClose={onClose} ariaLabel="Fork or save synth patch">
      <div className="w-full max-w-lg rounded-2xl border border-[#f0a84b]/25 bg-[#17130f] p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#58d68d] uppercase">
              <GitFork className="w-3 h-3" />
              PostgreSQL ltree + pgvector Commit
            </div>
            <h2 className="font-serif-display text-2xl text-[#fff6e5] mt-0.5">
              {saveMode === 'fork' ? 'Fork into Living SoundTree' : 'Plant a New Root Tree'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#b5a898] hover:text-[#fff6e5] hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {parentPatch && (
          <div className="grid grid-cols-2 rounded-lg bg-[#100d0a] p-1 text-xs">
            <button
              type="button"
              aria-pressed={saveMode === 'fork'}
              onClick={() => {
                setSaveMode('fork')
                if (parentIsPrivate && visibility === 'public') {
                  setVisibility(parentPatch.studio_id ? 'studio' : 'private')
                }
              }}
              className={`py-1.5 rounded-md transition truncate px-2 ${
                saveMode === 'fork' ? 'bg-[#58d68d] text-[#0e0c0a] font-semibold' : 'text-[#b5a898]'
              }`}
            >
              Fork of &ldquo;{parentPatch.title}&rdquo;
            </button>
            <button
              type="button"
              aria-pressed={saveMode === 'root'}
              onClick={() => setSaveMode('root')}
              className={`py-1.5 rounded-md transition ${
                saveMode === 'root' ? 'bg-[#f0a84b] text-[#0e0c0a] font-semibold' : 'text-[#b5a898]'
              }`}
            >
              Brand-New Root Tree
            </button>
          </div>
        )}

        <div className="rounded-lg bg-[#100d0a] border border-white/8 p-2.5 space-y-1.5">
          <div className="font-mono-tech text-[10px] text-[#9a8d7e]">Derived ltree path:</div>
          <div className="font-mono-tech text-[11px] text-[#58d68d] break-all">{ltreePreview}</div>
          {saveMode === 'fork' && diffEntries.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {diffEntries.slice(0, 6).map((d) => (
                <span
                  key={d.key}
                  className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#f0a84b]/15 text-[#f6c177]"
                >
                  {d.label}: {d.deltaText}
                </span>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#e07a5f]/50 bg-[#e07a5f]/15 px-3 py-2 text-xs text-[#ffd5ca]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs text-[#c5b9aa]">Patch Title</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={90}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Velvet Sub Horizon"
              className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#c5b9aa]">Sound Design Notes</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What did you tweak, and where does this sound shine?"
              className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#c5b9aa]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PatchCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0]"
              >
                {(['bass', 'lead', 'pad', 'pluck', 'keys', 'arp', 'fx'] as PatchCategory[]).map(
                  (c) => (
                    <option key={c} value={c}>
                      {c.toUpperCase()}
                    </option>
                  )
                )}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#c5b9aa]">Tags (comma-separated)</span>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-[#c5b9aa]">Visibility (PostgreSQL RLS Policy)</span>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  { id: 'public', label: 'Public Atlas', disabled: disallowPublicFork },
                  { id: 'private', label: 'Private Draft', disabled: false },
                  { id: 'studio', label: 'Private Studio', disabled: false },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  aria-pressed={visibility === opt.id}
                  onClick={() => setVisibility(opt.id)}
                  className={`py-2 px-2 rounded-lg border text-center transition disabled:opacity-35 disabled:cursor-not-allowed ${
                    visibility === opt.id
                      ? 'border-[#f0a84b] bg-[#f0a84b]/15 text-[#fff6e5] font-semibold'
                      : 'border-white/10 bg-[#100d0a] text-[#b5a898]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {disallowPublicFork && (
              <p className="text-[11px] text-[#9a8d7e]">
                Parent patch is private — database RLS blocks publishing public forks of private or
                studio patches.
              </p>
            )}
            {visibility === 'studio' && (
              <select
                aria-label="Target collaborative studio"
                value={studioId}
                onChange={(e) => setStudioId(e.target.value)}
                className="w-full mt-1.5 px-3 py-2 rounded-lg bg-[#0f0c0a] border border-[#58d68d]/40 text-sm text-[#f3ece0]"
              >
                {studios.length === 0 ? (
                  <option value="">No studios yet — create one in the Studios tab</option>
                ) : (
                  studios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.invite_code})
                    </option>
                  ))
                )}
              </select>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-[#58d68d] hover:bg-[#6fe09f] text-[#0e0c0a] font-semibold text-sm transition disabled:opacity-60"
          >
            {busy
              ? 'Writing 32-D Vector & ltree to PostgreSQL…'
              : saveMode === 'fork'
                ? 'Commit Fork to PostgreSQL'
                : 'Plant Root Patch'}
          </button>
        </form>
      </div>
    </DialogShell>
  )
}

// ---------------------------------------------------------------------------
// 3. AMPLIFY GEN 3 ARCHITECTURE & STACK FOOTPRINT INSPECTOR DRAWER
// ---------------------------------------------------------------------------
interface Gen3InspectorDrawerProps {
  open: boolean
  onClose: () => void
  telemetry: BackendTelemetry
  summary: AtlasSummary | null
  activePatch: PatchRecord | null
  liveVector: number[]
  vectorComputeMs: number
}

export function Gen3InspectorDrawer({
  open,
  onClose,
  telemetry,
  summary,
  activePatch,
  liveVector,
  vectorComputeMs,
}: Gen3InspectorDrawerProps) {
  const isOffline = telemetry.mode === 'offline-preview'
  const backendLabel =
    telemetry.mode === 'amplify-cloud'
      ? 'AWS Amplify Gen 3 Cloud (PG17)'
      : telemetry.mode === 'local-pglite'
        ? 'Local PGlite PG19 (Zero-Docker; Cloud: PG17)'
        : 'Offline In-Memory Preview'

  return (
    <DialogShell
      open={open}
      onClose={onClose}
      align="right"
      ariaLabel="AWS Amplify Gen 3 Architecture Inspector"
    >
      <div className="w-full max-w-md h-full bg-[#14110e] border-l border-[#f0a84b]/25 p-5 overflow-y-auto space-y-5 shadow-2xl">
        <div className="flex items-start justify-between border-b border-white/8 pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#f0a84b] uppercase">
              <Cpu className="w-3.5 h-3.5" />
              Under the Hood · AWS Amplify Gen 3
            </div>
            <h2 className="font-serif-display text-2xl text-[#fff6e5] mt-0.5">
              Architecture &amp; Stack Footprint
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#b5a898] hover:text-[#fff6e5] hover:bg-white/10"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Connection Telemetry */}
        <section className="rounded-xl border border-white/10 bg-[#0f0c0a] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2 text-xs">
            <span className="text-[#b5a898] inline-flex items-center gap-1.5 shrink-0">
              <Database className="w-3.5 h-3.5 text-[#58d68d]" /> Backend Mode
            </span>
            <span
              className={`font-mono-tech text-[11px] text-right ${
                isOffline ? 'text-[#f0a84b]' : 'text-[#58d68d]'
              }`}
            >
              {backendLabel}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#b5a898] inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#f0a84b]" /> Active Postgres RLS Role
            </span>
            <span className="font-mono-tech text-[11px] text-[#f0a84b]">
              {isOffline ? 'none (in-memory)' : telemetry.rlsRole}
            </span>
          </div>
          <div className="flex items-start justify-between text-xs gap-2">
            <span className="text-[#b5a898] shrink-0">Last Data API Call</span>
            <span
              className="font-mono-tech text-[10px] text-[#e6dccd] break-all text-right"
              title={telemetry.lastRpcName ?? ''}
            >
              {telemetry.lastRpcName ?? '—'}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#b5a898]">Measured Round-Trip</span>
            <span className="font-mono-tech text-[11px] text-[#67c8e5]">
              {telemetry.lastRpcMs !== null ? `${telemetry.lastRpcMs} ms` : '—'}
            </span>
          </div>
          <div className="pt-2 border-t border-white/6 flex flex-wrap gap-1.5">
            {(isOffline
              ? ['Browser Web Audio DSP', 'Static In-Memory Fallback']
              : [
                  telemetry.mode === 'amplify-cloud' ? 'PostgreSQL 17' : 'PGlite PG19 (Cloud: PG17)',
                  'pgvector',
                  'ltree',
                  'pg_trgm',
                  'Better Auth',
                  'RLS',
                ]
            ).map((tag) => (
              <span
                key={tag}
                className="font-mono-tech text-[10px] px-2 py-0.5 rounded bg-white/6 text-[#d8ccbc]"
              >
                {tag}
              </span>
            ))}
          </div>
        </section>

        {/* Live Patch ltree & Centered 32-D Acoustic Vector */}
        <section className="rounded-xl border border-white/10 bg-[#0f0c0a] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[10px] uppercase text-[#b5a898]">
              Client-Computed pgvector(32)
            </span>
            <span className="font-mono-tech text-[10px] text-[#58d68d]">
              {vectorComputeMs} ms · on-device
            </span>
          </div>
          {activePatch && (
            <div className="font-mono-tech text-[10px] text-[#f6c177] break-all bg-white/4 px-2 py-1.5 rounded">
              lineage: {activePatch.lineage}
            </div>
          )}
          <div>
            <div className="relative h-14 bg-black/45 p-1.5 rounded-lg flex items-center gap-[2px]">
              <div className="absolute inset-x-1.5 top-1/2 h-px bg-white/12 pointer-events-none" />
              {liveVector.map((v, i) => {
                const hPct = Math.max(6, Math.min(48, Math.round(Math.abs(v) * 145)))
                const pos = v >= 0
                return (
                  <div
                    key={i}
                    className="flex-1 h-full relative"
                    title={`dim[${i}] = ${v >= 0 ? '+' : ''}${v.toFixed(4)}`}
                  >
                    <div
                      className={`absolute inset-x-0 rounded-[1px] ${
                        pos ? 'bg-[#f0a84b]' : 'bg-[#67c8e5]'
                      }`}
                      style={
                        pos
                          ? { bottom: '50%', height: `${hPct}%` }
                          : { top: '50%', height: `${hPct}%` }
                      }
                    />
                  </div>
                )
              })}
            </div>
            <div className="grid grid-cols-4 font-mono-tech text-[8px] text-[#9a8d7e] mt-1 text-center">
              <span>0–11 Spectral</span>
              <span>12–15 Shape</span>
              <span>16–23 Env</span>
              <span>24–31 Cue</span>
            </div>
          </div>
          <p className="text-[11px] text-[#a89c8d] leading-relaxed">
            Rendered deterministically inside your browser via a Cytomic ZDF SVF probe + Radix-2
            FFT (12 log bands, centroid, rolloff, flatness, flux, ADSR ratios, harmonic &amp; stereo
            physics), mean-centered and L2-normalized for PostgreSQL{' '}
            <code className="font-mono-tech text-[#f0a84b]">vector_cosine_ops</code>.
          </p>
        </section>

        {/* Live Atlas Counters */}
        {summary && (
          <section className="grid grid-cols-3 gap-2">
            {[
              { label: 'Public Patches', value: summary.public_patches },
              { label: 'Root Trees', value: summary.root_trees },
              { label: 'Max Gen', value: `G${summary.max_generation}` },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-white/8 bg-[#0f0c0a] p-2.5 text-center"
              >
                <div className="font-mono-tech text-lg font-bold text-[#fff6e5]">{s.value}</div>
                <div className="font-mono-tech text-[9px] uppercase text-[#9a8d7e]">{s.label}</div>
              </div>
            ))}
          </section>
        )}

        {/* Self-Contained Stack Footprint (no hardcoded plan prices per AWS Amplify skill guidance) */}
        <section className="rounded-xl border border-[#58d68d]/25 bg-[#58d68d]/6 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 font-mono-tech text-[11px] text-[#58d68d] uppercase">
            <ShieldCheck className="w-4 h-4" />
            <span>Self-Contained Amplify Gen 3 Footprint</span>
          </div>
          <table className="w-full text-[11px]">
            <tbody className="divide-y divide-white/8">
              <tr>
                <td className="py-1.5 text-[#d8ccbc]">Static Vite Frontend + AWS WAF</td>
                <td className="py-1.5 text-right font-mono-tech text-[#58d68d]">Amplify</td>
              </tr>
              <tr>
                <td className="py-1.5 text-[#d8ccbc]">Managed PG17 + Better Auth + Data API</td>
                <td className="py-1.5 text-right font-mono-tech text-[#58d68d]">Amplify</td>
              </tr>
              <tr>
                <td className="py-1.5 text-[#d8ccbc]">DSP + 32-D Vectors + Stereo WAV/MIDI</td>
                <td className="py-1.5 text-right font-mono-tech text-[#67c8e5]">In-Browser</td>
              </tr>
              <tr>
                <td className="py-1.5 text-[#d8ccbc]">External AI / S3 / Lambda / Redis</td>
                <td className="py-1.5 text-right font-mono-tech text-[#58d68d]">None (0)</td>
              </tr>
            </tbody>
          </table>
          <div className="pt-1 flex items-start gap-1.5 text-[10px] text-[#a89c8d] leading-relaxed">
            <Sparkles className="w-3 h-3 text-[#f0a84b] shrink-0 mt-0.5" />
            <span>
              Zero external paid APIs (~2 KB per patch JSONB + 32-D vector). See{' '}
              <a
                href="https://aws.amazon.com/amplify/pricing/"
                target="_blank"
                rel="noreferrer"
                className="underline text-[#f6c177] hover:text-[#fff6e5]"
              >
                aws.amazon.com/amplify/pricing
              </a>{' '}
              for current plan allowances.
            </span>
          </div>
        </section>
      </div>
    </DialogShell>
  )
}
