import { createClient } from '@aws-amplifygen3/backend-client-js'
import type {
  AtlasSummary,
  AuthUser,
  BackendTelemetry,
  PatchCategory,
  PatchRecord,
  SearchPatchResult,
  SimilarPatchResult,
  StudioMemberRecord,
  StudioRecord,
  SynthPatchParams,
  TimbreAxes,
} from '../types/synth'
import {
  computeAcousticFingerprint,
  computeParamDiff,
  cosineSimilarity,
  sanitizeSynthPatchParams,
  sanitizeTimbreAxes,
  vectorToPgLiteral,
} from '../audio/fingerprint'
import { SEED_PATCHES } from '../audio/presets'

const DEFAULT_PATCH_PARAMS = SEED_PATCHES[0].params

function sanitizePatchRecord<T extends PatchRecord>(row: T): T {
  return {
    ...row,
    params: sanitizeSynthPatchParams(row.params, DEFAULT_PATCH_PARAMS),
    timbre_axes: sanitizeTimbreAxes(row.timbre_axes),
  }
}

const BACKEND_URL = (import.meta.env.AMPLIFY_BACKEND_URL || '').trim()
const BACKEND_KEY = (import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || '').trim()

let sdkClient: ReturnType<typeof createClient> | null = null

export function hasConfiguredBackend(): boolean {
  return Boolean(BACKEND_URL && BACKEND_KEY)
}

export function getBackendMode(): BackendTelemetry['mode'] {
  if (!hasConfiguredBackend()) return 'offline-preview'
  if (BACKEND_URL.includes('localhost') || BACKEND_URL.includes('127.0.0.1')) {
    return 'local-pglite'
  }
  return 'amplify-cloud'
}

export function getBackendEndpoint(): string {
  return BACKEND_URL || 'offline://in-memory'
}

function client() {
  if (!hasConfiguredBackend()) {
    throw new Error('Amplify Gen 3 backend URL is not configured in this build.')
  }
  if (!sdkClient) {
    sdkClient = createClient(BACKEND_URL, BACKEND_KEY)
  }
  return sdkClient
}

// Offline deterministic fallback dataset (used only if opened with zero backend URL)
let offlinePatches: PatchRecord[] | null = null
function getOfflinePatches(): PatchRecord[] {
  if (offlinePatches) return offlinePatches
  const byId = new Map(SEED_PATCHES.map((p) => [p.id, p]))
  const forkCounts = new Map<string, number>()
  for (const p of SEED_PATCHES) {
    if (p.parentId) forkCounts.set(p.parentId, (forkCounts.get(p.parentId) ?? 0) + 1)
  }
  offlinePatches = SEED_PATCHES.map((p) => {
    const fp = computeAcousticFingerprint(p.params)
    const parent = p.parentId ? byId.get(p.parentId) : undefined
    return {
      id: p.id,
      slug: p.slug,
      owner_id: 'system:synthgrove',
      author_name: p.authorName,
      title: p.title,
      description: p.description,
      category: p.category,
      tags: p.tags,
      parent_id: p.parentId,
      root_id: p.rootId,
      lineage: p.lineage,
      generation: p.generation,
      studio_id: null,
      is_public: true,
      is_system: true,
      params: p.params,
      param_diff: parent ? computeParamDiff(parent.params, p.params).json : {},
      acoustic_vec: fp.vector,
      timbre_axes: fp.axes,
      play_count: 0,
      fork_count: forkCounts.get(p.id) ?? 0,
      star_count: 0,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }
  })
  return offlinePatches
}

export function formatAmplifyError(
  error: { code?: string; message?: string; status?: number } | null
): string {
  if (!error) return 'Unexpected error.'
  switch (error.code) {
    case 'PASSWORD_TOO_SHORT':
      return 'Password must be at least 8 characters.'
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Incorrect email or password. Double-check your credentials and try again.'
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'An account with that email already exists. Switch to Sign In instead.'
    case '42501':
      return 'Permission denied by PostgreSQL Row-Level Security. Sign in or check studio visibility rules.'
    case 'WRITE_CONFLICT':
      return 'Save blocked by a uniqueness or Row-Level Security constraint.'
    case 'P0002':
      return 'No matching studio found for that invite code.'
    case 'DB_UNAVAILABLE':
      return 'Database is temporarily restarting (maintenance or failover). Please retry in a moment.'
    default:
      if (error.status === 0) {
        return 'Cannot reach the Amplify backend right now. Check your connection and retry.'
      }
      return error.message || 'Operation failed.'
  }
}

export interface TimedResult<T> {
  data: T
  rpcName: string
  durationMs: number
}

async function timed<T>(rpcName: string, fn: () => Promise<T>): Promise<TimedResult<T>> {
  const t0 = performance.now()
  const data = await fn()
  return {
    data,
    rpcName: hasConfiguredBackend() ? rpcName : `OFFLINE IN-MEMORY: ${rpcName}`,
    durationMs: Number(Math.max(0.4, performance.now() - t0).toFixed(1)),
  }
}

// ---------------------------------------------------------------------------
// AUTH OPERATIONS (Amplify Gen 3 Better Auth)
// ---------------------------------------------------------------------------
export async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (!hasConfiguredBackend()) return null
  const { data } = await client().auth.getSession()
  const u = data.session?.user
  if (!u) return null
  return {
    id: u.id,
    email: u.email ?? '',
    name: u.name ?? u.email?.split('@')[0] ?? 'Synthist',
  }
}

export async function signUpEmail(
  email: string,
  password: string,
  name: string
): Promise<{ user: AuthUser | null; error: string | null }> {
  if (!hasConfiguredBackend()) {
    return {
      user: null,
      error:
        'Start the local PGlite backend (npm run dev:local) or deploy to Amplify Gen 3 to sign up.',
    }
  }
  const { data, error } = await client().auth.signUp.email({ email, password, name })
  if (error) return { user: null, error: formatAmplifyError(error) }
  const u = data?.user ?? data?.session?.user
  if (!u) return { user: null, error: null }

  const handleBase = (name || email.split('@')[0] || 'synthist')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 18)
  const handle = `${handleBase || 'synthist'}_${u.id.slice(-5).toLowerCase()}`
  await client()
    .from('profiles')
    .upsert({ id: u.id, handle, display_name: name || handleBase }, { onConflict: 'id' })

  return {
    user: {
      id: u.id,
      email: u.email ?? email,
      name: u.name ?? name,
    },
    error: null,
  }
}

export async function signInEmail(
  email: string,
  password: string
): Promise<{ user: AuthUser | null; error: string | null }> {
  if (!hasConfiguredBackend()) {
    return {
      user: null,
      error:
        'Start the local PGlite backend (npm run dev:local) or deploy to Amplify Gen 3 to sign in.',
    }
  }
  const { data, error } = await client().auth.signIn.email({ email, password })
  if (error) return { user: null, error: formatAmplifyError(error) }
  const u = data?.user ?? data?.session?.user
  if (!u) {
    const sess = await fetchCurrentUser()
    return { user: sess, error: null }
  }
  return {
    user: {
      id: u.id,
      email: u.email ?? email,
      name: u.name ?? email.split('@')[0],
    },
    error: null,
  }
}

export async function signOutUser(): Promise<void> {
  if (!hasConfiguredBackend()) return
  await client().auth.signOut()
}

// ---------------------------------------------------------------------------
// PATCH DIRECTORY, PGVECTOR SIMILARITY, LTREE TREES & HYBRID RRF SEARCH
// ---------------------------------------------------------------------------
export async function fetchPatches(limit = 200): Promise<TimedResult<PatchRecord[]>> {
  return timed('GET /rest/patch_directory', async () => {
    if (!hasConfiguredBackend()) return getOfflinePatches()
    const { data, error } = await client()
      .from('patch_directory')
      .select('*')
      .order('created_at', { ascending: false })
      .order('star_count', { ascending: false })
      .limit(Math.min(500, limit))
    if (error) throw new Error(formatAmplifyError(error))
    return ((data ?? []) as PatchRecord[]).map(sanitizePatchRecord)
  })
}

export async function fetchSimilarPatches(
  acousticVector: number[],
  excludeId: string | null,
  matchLimit = 6
): Promise<TimedResult<SimilarPatchResult[]>> {
  return timed('RPC public.find_similar_patches (pgvector)', async () => {
    if (!hasConfiguredBackend()) {
      return getOfflinePatches()
        .filter((p) => p.id !== excludeId)
        .map((p) => ({
          ...p,
          similarity: Math.max(
            0,
            cosineSimilarity(acousticVector, (p.acoustic_vec as number[]) || [])
          ),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, matchLimit)
    }

    const { data, error } = await client().rpc('find_similar_patches', {
      query_vec: vectorToPgLiteral(acousticVector),
      exclude_id: excludeId,
      match_limit: matchLimit,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return ((data ?? []) as SimilarPatchResult[]).map(sanitizePatchRecord)
  })
}

export async function searchPatchesHybrid(
  queryText: string,
  acousticVector: number[] | null,
  categoryFilter: PatchCategory | null,
  matchLimit = 30
): Promise<TimedResult<SearchPatchResult[]>> {
  return timed('RPC public.search_patches (RRF)', async () => {
    if (!hasConfiguredBackend()) {
      const q = queryText.trim().toLowerCase()
      return getOfflinePatches()
        .filter((p) => !categoryFilter || p.category === categoryFilter)
        .filter(
          (p) =>
            !q ||
            p.title.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q))
        )
        .map((p) => {
          const vSim = acousticVector
            ? Math.max(0, cosineSimilarity(acousticVector, (p.acoustic_vec as number[]) || []))
            : 0
          return {
            ...p,
            rrf_score: vSim + p.star_count / 100,
            vec_sim: vSim,
          }
        })
        .sort((a, b) => b.rrf_score - a.rrf_score)
        .slice(0, matchLimit)
    }

    const { data, error } = await client().rpc('search_patches', {
      query_text: queryText,
      query_vec: acousticVector ? vectorToPgLiteral(acousticVector) : null,
      category_filter: categoryFilter,
      match_limit: matchLimit,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return ((data ?? []) as SearchPatchResult[]).map(sanitizePatchRecord)
  })
}

export async function fetchPatchTree(targetId: string): Promise<TimedResult<PatchRecord[]>> {
  return timed('RPC public.get_patch_tree (ltree)', async () => {
    if (!hasConfiguredBackend()) {
      const all = getOfflinePatches()
      const target = all.find((p) => p.id === targetId)
      if (!target) return []
      const rootLabel = target.lineage.split('.')[0]
      return all
        .filter((p) => p.lineage === rootLabel || p.lineage.startsWith(`${rootLabel}.`))
        .sort((a, b) => a.generation - b.generation || a.lineage.localeCompare(b.lineage))
    }

    const { data, error } = await client().rpc('get_patch_tree', { target_id: targetId })
    if (error) throw new Error(formatAmplifyError(error))
    return ((data ?? []) as PatchRecord[]).map(sanitizePatchRecord)
  })
}

export async function forkPatchRpc(input: {
  parentId: string
  title: string
  description: string
  category: PatchCategory
  tags: string[]
  authorName: string
  params: SynthPatchParams
  paramDiff: Record<string, { from: string | number; to: string | number }>
  acousticVector: number[]
  timbreAxes: TimbreAxes
  isPublic: boolean
  studioId: string | null
}): Promise<TimedResult<PatchRecord>> {
  return timed('RPC public.fork_patch', async () => {
    const { data, error } = await client().rpc('fork_patch', {
      p_parent_id: input.parentId,
      p_title: input.title,
      p_description: input.description,
      p_category: input.category,
      p_tags: input.tags,
      p_author_name: input.authorName,
      p_params: input.params,
      p_param_diff: input.paramDiff,
      p_acoustic_vec: vectorToPgLiteral(input.acousticVector),
      p_timbre_axes: input.timbreAxes,
      p_is_public: input.isPublic,
      p_studio_id: input.studioId,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return data as PatchRecord
  })
}

export async function createRootPatchRpc(input: {
  title: string
  description: string
  category: PatchCategory
  tags: string[]
  authorName: string
  params: SynthPatchParams
  acousticVector: number[]
  timbreAxes: TimbreAxes
  isPublic: boolean
  studioId: string | null
}): Promise<TimedResult<PatchRecord>> {
  return timed('RPC public.create_root_patch', async () => {
    const { data, error } = await client().rpc('create_root_patch', {
      p_title: input.title,
      p_description: input.description,
      p_category: input.category,
      p_tags: input.tags,
      p_author_name: input.authorName,
      p_params: input.params,
      p_acoustic_vec: vectorToPgLiteral(input.acousticVector),
      p_timbre_axes: input.timbreAxes,
      p_is_public: input.isPublic,
      p_studio_id: input.studioId,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return data as PatchRecord
  })
}

export async function deleteOwnPatch(patchId: string): Promise<TimedResult<boolean>> {
  return timed('DELETE /rest/patches', async () => {
    const { data, error } = await client()
      .from('patches')
      .delete()
      .eq('id', patchId)
      .select('id')
    if (error) throw new Error(formatAmplifyError(error))
    return Array.isArray(data) && data.length > 0
  })
}

export async function togglePatchStarRpc(
  patchId: string
): Promise<TimedResult<{ starred: boolean; star_count: number }>> {
  return timed('RPC public.toggle_patch_star', async () => {
    const { data, error } = await client().rpc('toggle_patch_star', { p_patch_id: patchId })
    if (error) throw new Error(formatAmplifyError(error))
    return data as { starred: boolean; star_count: number }
  })
}

export async function fetchMyStarredIds(): Promise<string[]> {
  if (!hasConfiguredBackend()) return []
  const { data, error } = await client().from('patch_stars').select('patch_id').limit(500)
  if (error || !data) return []
  return (data as Array<{ patch_id: string }>).map((r) => r.patch_id)
}

export async function recordPatchPlayRpc(patchId: string): Promise<void> {
  if (!hasConfiguredBackend()) return
  await client().rpc('record_patch_play', { p_patch_id: patchId })
}

export async function fetchAtlasSummary(): Promise<TimedResult<AtlasSummary>> {
  return timed('RPC public.atlas_summary', async () => {
    if (!hasConfiguredBackend()) {
      const list = getOfflinePatches()
      return {
        public_patches: list.length,
        root_trees: list.filter((p) => p.generation === 0).length,
        max_generation: Math.max(...list.map((p) => p.generation)),
        total_forks: list.reduce((a, b) => a + b.fork_count, 0),
        total_stars: list.reduce((a, b) => a + b.star_count, 0),
        total_plays: list.reduce((a, b) => a + b.play_count, 0),
      }
    }
    const { data, error } = await client().rpc('atlas_summary', {})
    if (error) throw new Error(formatAmplifyError(error))
    return data as AtlasSummary
  })
}

// ---------------------------------------------------------------------------
// COLLABORATIVE STUDIOS (Invite-code gated RLS via private.my_studio_ids)
// ---------------------------------------------------------------------------
export async function fetchMyStudios(): Promise<TimedResult<StudioRecord[]>> {
  return timed('GET /rest/studios', async () => {
    if (!hasConfiguredBackend()) return []
    const { data, error } = await client()
      .from('studios')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw new Error(formatAmplifyError(error))
    return (data ?? []) as StudioRecord[]
  })
}

export async function fetchStudioMembers(studioId: string): Promise<{
  members: StudioMemberRecord[]
  error: string | null
}> {
  if (!hasConfiguredBackend()) return { members: [], error: null }
  const { data, error } = await client()
    .from('studio_members')
    .select('*')
    .eq('studio_id', studioId)
    .order('joined_at', { ascending: true })
  if (error) return { members: [], error: formatAmplifyError(error) }
  return { members: (data ?? []) as StudioMemberRecord[], error: null }
}

export async function createStudioRpc(
  name: string,
  description: string,
  displayName: string
): Promise<TimedResult<StudioRecord>> {
  return timed('RPC public.create_studio', async () => {
    const { data, error } = await client().rpc('create_studio', {
      p_name: name,
      p_description: description,
      p_display_name: displayName,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return data as StudioRecord
  })
}

export async function joinStudioByCodeRpc(
  inviteCode: string,
  displayName: string
): Promise<TimedResult<StudioRecord>> {
  return timed('RPC public.join_studio_by_code', async () => {
    const { data, error } = await client().rpc('join_studio_by_code', {
      p_invite_code: inviteCode,
      p_display_name: displayName,
    })
    if (error) throw new Error(formatAmplifyError(error))
    return data as StudioRecord
  })
}

export async function leaveStudioRpc(studioId: string): Promise<TimedResult<boolean>> {
  return timed('RPC public.leave_studio', async () => {
    const { data, error } = await client().rpc('leave_studio', { p_studio_id: studioId })
    if (error) throw new Error(formatAmplifyError(error))
    return Boolean(data)
  })
}

export async function deleteStudio(studioId: string): Promise<TimedResult<boolean>> {
  return timed('DELETE /rest/studios', async () => {
    const { data, error } = await client()
      .from('studios')
      .delete()
      .eq('id', studioId)
      .select('id')
    if (error) throw new Error(formatAmplifyError(error))
    return Array.isArray(data) && data.length > 0
  })
}
