import { useEffect, useState } from 'react'
import { Check, Copy, Lock, LogOut, Play, Plus, ShieldCheck, Trash2, Users } from 'lucide-react'
import type { AuthUser, PatchRecord, StudioMemberRecord, StudioRecord } from '../types/synth'
import { fetchStudioMembers } from '../lib/backend'

interface StudiosViewProps {
  user: AuthUser | null
  studios: StudioRecord[]
  allPatches: PatchRecord[]
  onOpenAuth: () => void
  onCreateStudio: (name: string, description: string) => Promise<void>
  onJoinStudio: (inviteCode: string) => Promise<void>
  onLeaveStudio: (studio: StudioRecord) => Promise<void>
  onDeleteStudio: (studio: StudioRecord) => Promise<void>
  onLoadPatch: (patch: PatchRecord) => void
  onAuditionPatch: (patch: PatchRecord) => void
  onOpenSaveToStudio: (studioId: string) => void
  onNotify: (msg: string) => void
}

export function StudiosView({
  user,
  studios,
  allPatches,
  onOpenAuth,
  onCreateStudio,
  onJoinStudio,
  onLeaveStudio,
  onDeleteStudio,
  onLoadPatch,
  onAuditionPatch,
  onOpenSaveToStudio,
  onNotify,
}: StudiosViewProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedStudioId, setSelectedStudioId] = useState<string | null>(null)
  const [members, setMembers] = useState<StudioMemberRecord[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const activeStudioId =
    selectedStudioId && studios.some((s) => s.id === selectedStudioId)
      ? selectedStudioId
      : studios[0]?.id ?? null
  const activeStudio = studios.find((s) => s.id === activeStudioId) ?? null

  useEffect(() => {
    setConfirmDeleteId(null)
    if (!activeStudioId || !user) {
      setMembers([])
      setMembersError(null)
      return
    }
    let cancelled = false
    setMembersLoading(true)
    setMembersError(null)
    fetchStudioMembers(activeStudioId).then((res) => {
      if (cancelled) return
      setMembers(res.members)
      setMembersError(res.error)
      setMembersLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [activeStudioId, user, studios.length])

  if (!user) {
    return (
      <div className="rounded-xl border border-[#f0a84b]/25 bg-[#161310] p-8 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#58d68d]/15 border border-[#58d68d]/30 text-[#58d68d] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="font-serif-display text-3xl text-[#fff6e5]">
          Private Collaborative Jam Studios
        </h2>
        <p className="text-sm text-[#c5b9aa] leading-relaxed">
          Create invite-only rooms for your indie game soundtrack, band, or classroom workshop.
          Private studio patches are enforced directly inside{' '}
          <strong className="text-[#f3ece0]">PostgreSQL Row-Level Security</strong> — outsiders and
          anonymous visitors receive zero rows across both browsing and acoustic similarity search.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-sm transition"
        >
          Sign In or Create Free Account
        </button>
      </div>
    )
  }

  const studioPatches = activeStudio
    ? allPatches.filter((p) => p.studio_id === activeStudio.id)
    : []
  const isOwner = Boolean(activeStudio && activeStudio.owner_id === user.id)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return
    setBusy(true)
    setError(null)
    try {
      await onCreateStudio(name.trim(), description.trim())
      setName('')
      setDescription('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create studio.')
    } finally {
      setBusy(false)
    }
  }

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inviteCode.trim()) return
    setBusy(true)
    setError(null)
    try {
      await onJoinStudio(inviteCode.trim())
      setInviteCode('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join studio.')
    } finally {
      setBusy(false)
    }
  }

  const handleLeave = async () => {
    if (!activeStudio || isOwner) return
    setBusy(true)
    setError(null)
    try {
      await onLeaveStudio(activeStudio)
      setSelectedStudioId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave studio.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!activeStudio || !isOwner) return
    if (confirmDeleteId !== activeStudio.id) {
      setConfirmDeleteId(activeStudio.id)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onDeleteStudio(activeStudio)
      setConfirmDeleteId(null)
      setSelectedStudioId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete studio.')
    } finally {
      setBusy(false)
    }
  }

  const copyCode = async (studio: StudioRecord) => {
    try {
      await navigator.clipboard.writeText(studio.invite_code)
      setCopiedId(studio.id)
      onNotify(`Copied invite code ${studio.invite_code} to clipboard.`)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      onNotify(`Invite code: ${studio.invite_code} (copy manually — clipboard blocked)`)
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#e07a5f]/50 bg-[#e07a5f]/15 px-4 py-2.5 text-sm text-[#ffd5ca]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Create / Join + My Studios List */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#161310] p-4 space-y-3">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-wider text-[#f0a84b]">
              Create Private Studio
            </h3>
            <form onSubmit={handleCreate} className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b5a898]">Studio Name</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Starfall Indie OST Room"
                  className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b5a898]">Description (Optional)</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., Boss themes & UI chimes"
                  className="w-full px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-sm transition disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                Create Studio &amp; Generate Invite Code
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#161310] p-4 space-y-3">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-wider text-[#67c8e5]">
              Join via Invite Code
            </h3>
            <form onSubmit={handleJoin} className="flex gap-2">
              <label htmlFor="studio-invite-code" className="sr-only">
                Studio invite code
              </label>
              <input
                id="studio-invite-code"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="GROVE-XXXXXX"
                className="flex-1 px-3 py-2 rounded-lg bg-[#0f0c0a] border border-white/12 font-mono-tech text-sm text-[#f3ece0] placeholder:text-[#9a8d7e]"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[#67c8e5]/20 hover:bg-[#67c8e5]/35 border border-[#67c8e5]/40 text-[#a5e5f7] font-semibold text-sm transition disabled:opacity-60"
              >
                Join
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#161310] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-mono-tech text-[11px] uppercase tracking-wider text-[#b5a898]">
                Your Studios ({studios.length})
              </h3>
              <span className="font-mono-tech text-[10px] text-[#58d68d]">RLS Scoped</span>
            </div>
            {studios.length === 0 ? (
              <p className="text-xs text-[#9a8d7e] py-4 text-center">
                No studios yet. Create one above or enter a collaborator&apos;s invite code.
              </p>
            ) : (
              <div className="space-y-1.5">
                {studios.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={s.id === activeStudioId}
                    onClick={() => setSelectedStudioId(s.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition ${
                      s.id === activeStudioId
                        ? 'border-[#f0a84b] bg-[#f0a84b]/12'
                        : 'border-white/8 bg-[#120f0c] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#fff6e5] truncate">
                        {s.name}
                      </span>
                      <span className="font-mono-tech text-[10px] text-[#58d68d] shrink-0">
                        {s.invite_code}
                      </span>
                    </div>
                    {s.description && (
                      <p className="text-xs text-[#a89c8d] truncate mt-0.5">{s.description}</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Studio Workspace */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#161310] p-5 space-y-4">
          {!activeStudio ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 text-[#b5a898]">
              <Lock className="w-8 h-8 text-[#58d68d]/60 mb-2" />
              <p className="text-sm text-[#e6dccd] font-medium">
                Select or create a studio to view private collaborative patches
              </p>
              <p className="text-xs text-[#9a8d7e] mt-1 max-w-md">
                Every patch saved into a studio stays hidden from the public atlas and visible only
                to invited members via database Row-Level Security.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/8">
                <div>
                  <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#58d68d] uppercase">
                    <Lock className="w-3 h-3" />
                    Private RLS Studio
                  </div>
                  <h2 className="font-serif-display text-3xl text-[#fff6e5]">
                    {activeStudio.name}
                  </h2>
                  {activeStudio.description && (
                    <p className="text-xs text-[#b5a898] mt-0.5">{activeStudio.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyCode(activeStudio)}
                    aria-label={`Copy invite code ${activeStudio.invite_code}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#120f0c] border border-[#58d68d]/35 font-mono-tech text-xs text-[#58d68d] hover:bg-[#58d68d]/10 transition"
                  >
                    {copiedId === activeStudio.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {activeStudio.invite_code}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSaveToStudio(activeStudio.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f0a84b] hover:bg-[#f6b963] text-[#0e0c0a] font-semibold text-xs transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Current Synth Here
                  </button>
                </div>
              </div>

              {/* Members */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 font-mono-tech text-[10px] uppercase text-[#b5a898]">
                    <Users className="w-3.5 h-3.5 text-[#67c8e5]" />
                    <span>
                      Members ({membersLoading ? '…' : members.length})
                    </span>
                  </div>
                  {isOwner ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono-tech text-[10px] transition ${
                        confirmDeleteId === activeStudio.id
                          ? 'bg-[#e07a5f] text-[#0e0c0a] font-semibold'
                          : 'bg-[#e07a5f]/15 hover:bg-[#e07a5f]/28 text-[#ffbfa9]'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                      {confirmDeleteId === activeStudio.id ? 'Confirm Delete Studio?' : 'Delete Studio'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleLeave()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/6 hover:bg-white/12 text-[#c5b9aa] hover:text-[#fff6e5] font-mono-tech text-[10px] transition"
                    >
                      <LogOut className="w-3 h-3" />
                      Leave Studio
                    </button>
                  )}
                </div>

                {membersError ? (
                  <p className="text-xs text-[#ffd5ca] bg-[#e07a5f]/15 border border-[#e07a5f]/35 rounded-lg px-3 py-2">
                    Could not load member list: {membersError}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {members.map((m) => (
                      <span
                        key={m.user_id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/6 border border-white/10 text-xs text-[#e8ded0]"
                      >
                        <span>{m.display_name}</span>
                        <span className="font-mono-tech text-[9px] uppercase text-[#f0a84b]">
                          {m.role}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Studio Patches */}
              <div className="space-y-2 pt-2">
                <div className="font-mono-tech text-[10px] uppercase text-[#b5a898]">
                  Studio Patches ({studioPatches.length})
                </div>
                {studioPatches.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-xs text-[#a89c8d]">
                    No patches saved to this studio yet. Click{' '}
                    <strong className="text-[#f0a84b]">Save Current Synth Here</strong> to lock a
                    private sound inside this room.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {studioPatches.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-white/10 bg-[#120f0c] p-3 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#fff6e5] truncate">
                              {p.title}
                            </span>
                            <span className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-[#58d68d]/15 text-[#58d68d] shrink-0">
                              PRIVATE
                            </span>
                          </div>
                          <p
                            className="font-mono-tech text-[10px] text-[#9a8d7e] mt-0.5 truncate"
                            title={p.lineage}
                          >
                            {p.author_name} · {p.lineage}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAuditionPatch(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#f0a84b]/18 hover:bg-[#f0a84b]/30 text-[#f6c177] text-[11px] font-mono-tech"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Hear
                          </button>
                          <button
                            type="button"
                            onClick={() => onLoadPatch(p)}
                            className="px-2.5 py-1 rounded bg-white/8 hover:bg-white/15 text-[#f3ece0] text-[11px] font-mono-tech"
                          >
                            Open in Studio
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
