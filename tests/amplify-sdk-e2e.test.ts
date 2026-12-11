import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { startPgliteServer } from '../scripts/dev-pglite-server.mjs'
import { SEED_PATCHES } from '../src/audio/presets'
import { computeAcousticFingerprint, vectorToPgLiteral } from '../src/audio/fingerprint'

let srv: Awaited<ReturnType<typeof startPgliteServer>>

describe('Real @aws-amplifygen3/backend-client-js SDK E2E against PGlite (PG19 WASM mirror)', () => {
  beforeAll(async () => {
    srv = await startPgliteServer({ port: 0 })
  })

  afterAll(async () => {
    await srv?.close()
  })

  it('runs public reads, Better Auth sign-up/in, pgvector RPC, ltree fork, and private studio RLS via official SDK', async () => {
    const anon = createClient(srv.endpoint, 'hpk_v1.local')
    const userA = createClient(srv.endpoint, 'hpk_v1.local')
    const userB = createClient(srv.endpoint, 'hpk_v1.local')

    // 1. Public catalog read via anon role
    const { data: pubList, error: pubErr } = await anon
      .from('patch_directory')
      .select('id, slug, title, lineage, generation')
      .order('star_count', { ascending: false })
      .limit(20)
    expect(pubErr).toBeNull()
    expect(pubList).toHaveLength(15)

    // 2. Sign up two users via Amplify Gen 3 Better Auth client
    const pass = 'SynthGrove!2026'
    const upA = await userA.auth.signUp.email({
      email: 'maya@synthgrove.dev',
      password: pass,
      name: 'Maya Chen',
    })
    expect(upA.error).toBeNull()
    expect(upA.data?.user?.email).toBe('maya@synthgrove.dev')

    const upB = await userB.auth.signUp.email({
      email: 'sam@synthgrove.dev',
      password: pass,
      name: 'Sam Patel',
    })
    expect(upB.error).toBeNull()

    // Verify getSession returns the signed-in user
    const sessA = await userA.auth.getSession()
    expect(sessA.data.session?.user.email).toBe('maya@synthgrove.dev')

    // 3. pgvector similarity RPC through official SDK
    const base = SEED_PATCHES[0]
    const fp = computeAcousticFingerprint(base.params)
    const simRes = await anon.rpc('find_similar_patches', {
      query_vec: vectorToPgLiteral(fp.vector),
      exclude_id: base.id,
      match_limit: 4,
    })
    expect(simRes.error).toBeNull()
    expect(Array.isArray(simRes.data)).toBe(true)
    expect((simRes.data as unknown[]).length).toBe(4)

    // 4. User A forks a private draft via fork_patch RPC
    const forkRes = await userA.rpc('fork_patch', {
      p_parent_id: base.id,
      p_title: 'SDK Private Draft',
      p_description: 'Testing Amplify SDK RLS end to end',
      p_category: 'bass',
      p_tags: ['draft', 'sdk'],
      p_author_name: 'Maya Chen',
      p_params: base.params,
      p_param_diff: { filterCutoff: { from: 680, to: 1400 } },
      p_acoustic_vec: vectorToPgLiteral(fp.vector),
      p_timbre_axes: fp.axes,
      p_is_public: false,
      p_studio_id: null,
    })
    expect(forkRes.error).toBeNull()
    const forkedId = (forkRes.data as { id: string }).id
    expect(forkedId).toBeTruthy()

    // Owner sees it; User B and anon do NOT
    const ownRows = await userA.from('patches').select('id').eq('id', forkedId)
    expect(ownRows.data).toHaveLength(1)

    const bRows = await userB.from('patches').select('id').eq('id', forkedId)
    expect(bRows.data).toHaveLength(0)

    const anonRows = await anon.from('patches').select('id').eq('id', forkedId)
    expect(anonRows.data).toHaveLength(0)

    // 5. Collaborative Studio invite-code flow via SDK
    const studioRes = await userA.rpc('create_studio', {
      p_name: 'Chronicle OST',
      p_description: 'Shared synth cues',
      p_display_name: 'Maya Chen',
    })
    expect(studioRes.error).toBeNull()
    const studio = studioRes.data as { id: string; invite_code: string }
    expect(studio.invite_code).toMatch(/^GROVE-/)

    const joinRes = await userB.rpc('join_studio_by_code', {
      p_invite_code: studio.invite_code,
      p_display_name: 'Sam Patel',
    })
    expect(joinRes.error).toBeNull()

    const membersB = await userB
      .from('studio_members')
      .select('user_id, display_name, role')
      .eq('studio_id', studio.id)
    expect(membersB.error).toBeNull()
    expect(membersB.data).toHaveLength(2)

    // 6. Clean up & sign out
    const delRes = await userA.from('patches').delete().eq('id', forkedId).select('id')
    expect(delRes.error).toBeNull()
    expect(delRes.data).toHaveLength(1)

    const outA = await userA.auth.signOut()
    expect(outA.error).toBeNull()
  })
})
