/**
 * Amplify Gen 3 end-to-end backend SDK verification script
 * Follows the official aws-amplify v3 skill recipe (`references/backend-page-with-login.md`):
 *   AMPLIFY_BACKEND_URL=<url> AMPLIFY_BACKEND_PUBLISHABLE_KEY=<key> \
 *   CHECK_LOGIN_PASSWORD="<throwaway>" node scripts/check-login.mjs
 *
 * Verifies:
 *  1. Sign up + sign in for two isolated users (A and B) via @aws-amplifygen3/backend-client-js
 *  2. Public read (15 seeded patches), pgvector similarity RPC, ltree genealogy RPC
 *  3. Private draft fork via fork_patch RPC: visible to owner A, hidden from B and anon
 *  4. Collaborative Studio RLS: A creates studio + private studio patch (hidden from B),
 *     B joins via invite code (now sees patch), and public-fork exfiltration is rejected
 *  5. Cleans up test rows & studio (and prints created test user emails for deletion on cloud preview)
 */
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const password = process.env.CHECK_LOGIN_PASSWORD
if (!password || password.length < 8) {
  console.error('Set CHECK_LOGIN_PASSWORD (min 8 chars) to run check-login.mjs')
  process.exit(1)
}

async function createUserClient(tag) {
  const backend = createClientFromEnv()
  const email = `check-${tag}-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.com`
  console.log('test user:', email)
  const up = await backend.auth.signUp.email({ email, password, name: `Synth ${tag.toUpperCase()}` })
  if (up.error) throw new Error(`signUp(${tag}): ${up.error.code || ''} ${up.error.message}`)
  const inn = await backend.auth.signIn.email({ email, password })
  if (inn.error) throw new Error(`signIn(${tag}): ${inn.error.code || ''} ${inn.error.message}`)
  return { backend, email }
}

const anon = createClientFromEnv()
const { data: pubRows, error: pubErr } = await anon
  .from('patch_directory')
  .select('id, slug, params, timbre_axes')
  .limit(20)
if (pubErr) throw new Error(`anon select failed: ${pubErr.code} ${pubErr.message}`)

const first = pubRows?.[0]
if (!first) throw new Error('Expected seeded patches in public.patch_directory')

const { backend: a } = await createUserClient('a')
const { backend: b } = await createUserClient('b')

const unitVec = `[${Array.from({ length: 32 }, (_, i) => (i === 0 ? '1' : '0')).join(',')}]`
const forkRes = await a.rpc('fork_patch', {
  p_parent_id: first.id,
  p_title: 'Private RLS Check Fork',
  p_description: 'Created by check-login.mjs',
  p_category: 'bass',
  p_tags: ['rls-test'],
  p_author_name: 'Check A',
  p_params: first.params,
  p_param_diff: {},
  p_acoustic_vec: unitVec,
  p_timbre_axes: first.timbre_axes,
  p_is_public: false,
  p_studio_id: null,
})
if (forkRes.error) throw new Error(`fork_patch failed: ${forkRes.error.code} ${forkRes.error.message}`)
const createdId = forkRes.data?.id

let studioId = null
let studioPatchId = null

try {
  const own = (await a.from('patches').select('id').eq('id', createdId)).data?.length ?? 0
  const other = (await b.from('patches').select('id').eq('id', createdId)).data?.length ?? 0
  const anonSeen = (await anon.from('patches').select('id').eq('id', createdId)).data?.length ?? 0

  const sim = await a.rpc('find_similar_patches', {
    query_vec: unitVec,
    exclude_id: first.id,
    match_limit: 4,
  })
  if (sim.error) throw new Error(`find_similar_patches failed: ${sim.error.message}`)

  const tree = await anon.rpc('get_patch_tree', { target_id: first.id })
  if (tree.error) throw new Error(`get_patch_tree failed: ${tree.error.message}`)

  // Step 4: Collaborative Studio RLS isolation + invite-code join + anti-exfiltration check
  const studioRes = await a.rpc('create_studio', {
    p_name: 'RLS Verify Studio',
    p_description: 'Temporary check-login studio',
    p_display_name: 'Check A',
  })
  if (studioRes.error) throw new Error(`create_studio failed: ${studioRes.error.message}`)
  studioId = studioRes.data?.id
  const inviteCode = studioRes.data?.invite_code

  const studioPatchRes = await a.rpc('create_root_patch', {
    p_title: 'Studio Confidential Cue',
    p_description: 'Private to RLS Verify Studio',
    p_category: 'pad',
    p_tags: ['studio-rls'],
    p_author_name: 'Check A',
    p_params: first.params,
    p_acoustic_vec: unitVec,
    p_timbre_axes: first.timbre_axes,
    p_is_public: false,
    p_studio_id: studioId,
  })
  if (studioPatchRes.error) throw new Error(`studio patch failed: ${studioPatchRes.error.message}`)
  studioPatchId = studioPatchRes.data?.id

  const studioBeforeJoin = (await b.from('patches').select('id').eq('id', studioPatchId)).data?.length ?? 0
  const joinRes = await b.rpc('join_studio_by_code', {
    p_invite_code: inviteCode,
    p_display_name: 'Check B',
  })
  if (joinRes.error) throw new Error(`join_studio_by_code failed: ${joinRes.error.message}`)
  const studioAfterJoin = (await b.from('patches').select('id').eq('id', studioPatchId)).data?.length ?? 0

  // Verify collaborator B cannot leak private studio patch publicly
  const leakAttempt = await b.rpc('fork_patch', {
    p_parent_id: studioPatchId,
    p_title: 'Attempted Leak',
    p_description: '',
    p_category: 'pad',
    p_tags: [],
    p_author_name: 'Check B',
    p_params: first.params,
    p_param_diff: {},
    p_acoustic_vec: unitVec,
    p_timbre_axes: first.timbre_axes,
    p_is_public: true,
    p_studio_id: null,
  })
  const leakBlocked = Boolean(leakAttempt.error)

  const ok =
    (pubRows?.length ?? 0) >= 15 &&
    own === 1 &&
    other === 0 &&
    anonSeen === 0 &&
    (sim.data?.length ?? 0) >= 4 &&
    (tree.data?.length ?? 0) >= 5 &&
    studioBeforeJoin === 0 &&
    studioAfterJoin === 1 &&
    leakBlocked

  console.log(
    {
      seededPublic: pubRows?.length ?? 0,
      own,
      other,
      anonSeen,
      similarCount: sim.data?.length ?? 0,
      treeNodes: tree.data?.length ?? 0,
      studioBeforeJoin,
      studioAfterJoin,
      leakBlocked,
    },
    ok ? 'OK' : 'FAIL'
  )
  process.exitCode = ok ? 0 : 1
} finally {
  if (createdId) await a.from('patches').delete().eq('id', createdId)
  if (studioPatchId) await a.from('patches').delete().eq('id', studioPatchId)
  if (studioId) await a.from('studios').delete().eq('id', studioId)
}
