import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAmplifyCompatibleDb, asRole } from '../scripts/pglite-runtime.mjs'
import { SEED_PATCHES } from '../src/audio/presets'
import { computeAcousticFingerprint, vectorToPgLiteral } from '../src/audio/fingerprint'

let db: Awaited<ReturnType<typeof createAmplifyCompatibleDb>>['db']

describe('Amplify Gen 3 PostgreSQL Migrations, Extensions, Indexes & Adversarial RLS', () => {
  beforeAll(async () => {
    const res = await createAmplifyCompatibleDb()
    db = res.db
    expect(res.totalMigrations).toBe(3)
    expect(res.applied).toHaveLength(3)
  })

  afterAll(async () => {
    await db?.close()
  })

  it('seeds all 15 starter patches across 3 ltree trees with RLS on every public table and clean SECURITY INVOKER reads', async () => {
    const rlsCheck = await db.query<{ relname: string; relrowsecurity: boolean }>(`
      select relname, relrowsecurity
      from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'
      order by relname
    `)
    expect(rlsCheck.rows.length).toBeGreaterThanOrEqual(5)
    for (const row of rlsCheck.rows) {
      expect(row.relrowsecurity, `RLS must be ON for public.${row.relname}`).toBe(true)
    }

    // Confirm redundant PK-prefix indexes were removed
    const redIdx = await db.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public'
        and indexname in ('patch_stars_patch_idx', 'studio_members_studio_idx')
    `)
    expect(redIdx.rows).toHaveLength(0)

    // Confirm read RPCs + atlas_summary + leave_studio are SECURITY INVOKER (prosecdef = false)
    const secCheck = await db.query<{ proname: string; prosecdef: boolean }>(`
      select proname, prosecdef from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('find_similar_patches', 'search_patches', 'get_patch_tree', 'atlas_summary', 'leave_studio')
    `)
    expect(secCheck.rows).toHaveLength(5)
    for (const row of secCheck.rows) {
      expect(row.prosecdef, `public.${row.proname} should be SECURITY INVOKER`).toBe(false)
    }

    const summary = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ atlas_summary: Record<string, number> }>(
        'select public.atlas_summary()'
      )
      return r.rows[0].atlas_summary
    })
    expect(summary.public_patches).toBe(15)
    expect(summary.root_trees).toBe(3)
    expect(summary.max_generation).toBe(2)
    expect('total_patches' in summary).toBe(false)
  })

  it('queries living ltree genealogy trees using leakproof B-tree patches_root_idx under RLS', async () => {
    const acidId = '11111111-1111-4111-8111-111111110003'
    const tree = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ slug: string; generation: number; lineage: string }>(
        'select slug, generation, lineage from public.get_patch_tree($1::uuid)',
        [acidId]
      )
      return r.rows
    })
    expect(tree).toHaveLength(5)
    expect(tree[0].slug).toBe('analog-horizon')
    expect(tree[0].generation).toBe(0)
    expect(tree.some((n) => n.lineage === 'analog_horizon.neon_sub_pluck.acid_resonant_lead')).toBe(
      true
    )

    // Verify B-tree root_id lookup pushes cleanly into patches_root_idx under anon RLS
    const rootPlan = await asRole(db, 'anon', null, async (tx) => {
      await tx.exec('set local enable_seqscan = off')
      const r = await tx.query<{ 'QUERY PLAN': string }>(
        `explain select id from public.patches where root_id = '11111111-1111-4111-8111-111111110001'::uuid`
      )
      return r.rows.map((row) => row['QUERY PLAN']).join('\n')
    })
    expect(rootPlan).toContain('patches_root_idx')
  })

  it('ranks acoustic neighbors via pgvector cosine distance RPC, plans HNSW index, and guards zero vectors', async () => {
    const analogRoot = SEED_PATCHES[0]
    const fp = computeAcousticFingerprint(analogRoot.params)
    const neighbors = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ slug: string; similarity: number }>(
        'select slug, similarity from public.find_similar_patches($1, $2::uuid, 5)',
        [vectorToPgLiteral(fp.vector), analogRoot.id]
      )
      return r.rows
    })
    expect(neighbors).toHaveLength(5)
    expect(neighbors[0].similarity).toBeGreaterThan(0.45)
    expect(neighbors[0].similarity).toBeGreaterThanOrEqual(neighbors[1].similarity)
    expect(neighbors.every((n) => n.slug !== 'analog-horizon')).toBe(true)

    // Verify pgvector HNSW index is planned when ordering by cosine distance under anon RLS
    const hnswPlan = await asRole(db, 'anon', null, async (tx) => {
      await tx.exec('set local enable_seqscan = off')
      const r = await tx.query<{ 'QUERY PLAN': string }>(
        `explain select id from public.patches order by acoustic_vec operator(extensions.<=>) $1::extensions.vector(32) limit 5`,
        [vectorToPgLiteral(fp.vector)]
      )
      return r.rows.map((row) => row['QUERY PLAN']).join('\n')
    })
    expect(hnswPlan).toContain('patches_acoustic_hnsw_idx')

    // Zero vector query must return 0 rows, never NaN -> 1.0
    const zeroVec = `[${Array(32).fill(0).join(',')}]`
    const zeroRes = await asRole(db, 'anon', null, (tx) =>
      tx.query('select id, similarity from public.find_similar_patches($1, null, 5)', [zeroVec])
    )
    expect(zeroRes.rows).toHaveLength(0)
  })

  it('supports hybrid RRF search with typo tolerance, escaped ILIKE wildcards, and vec_hits past 60 rows', async () => {
    const results = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ slug: string; rrf_score: number }>(
        `select slug, rrf_score from public.search_patches('rezonant', null, null, 5)`
      )
      return r.rows
    })
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].slug).toBe('acid-resonant-lead')

    // Escaped '%' must NOT match all patches
    const pctRes = await asRole(db, 'anon', null, (tx) =>
      tx.query(`select slug from public.search_patches('%', null, null, 30)`)
    )
    expect(pctRes.rows).toHaveLength(0)

    // Acoustic browse (empty text + query_vec) MUST include exact vector match from vec_hits
    const chime = SEED_PATCHES.find((p) => p.slug === 'save-point-chime')!
    const chimeVec = vectorToPgLiteral(computeAcousticFingerprint(chime.params).vector)
    const browseByEar = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ slug: string; vec_sim: number }>(
        `select slug, vec_sim from public.search_patches('', $1, null, 5)`,
        [chimeVec]
      )
      return r.rows
    })
    expect(browseByEar[0].slug).toBe('save-point-chime')
    expect(browseByEar[0].vec_sim).toBeGreaterThan(0.999)
  })

  it('blocks all adversarial SQL/RLS exploits (direct REST writes, invite_code tamper, null-step crash, zero-vec, private/cross-studio leak, owner lockout, private fork count leak)', async () => {
    const userA = 'user_maya_001'
    const userB = 'user_sam_002'
    const userC = 'user_stranger_003'
    const basePatch = SEED_PATCHES[0]
    const fp = computeAcousticFingerprint(basePatch.params)
    const zeroVec = `[${Array(32).fill(0).join(',')}]`

    // Exploit 1a/b: Direct INSERT and UPDATE on public.patches MUST be rejected (42501)
    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(
          `insert into public.patches (slug, owner_id, title, category, lineage, params, acoustic_vec, timbre_axes, star_count)
           values ('spoof', $1, 'Spoof', 'bass', extensions.text2ltree('analog_horizon.spoof'), '{}'::jsonb, $2::extensions.vector(32), '{}'::jsonb, 777777)`,
          [userB, vectorToPgLiteral(fp.vector)]
        )
      )
    ).rejects.toThrow()
    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(`update public.patches set star_count = 99999 where id = $1::uuid`, [basePatch.id])
      )
    ).rejects.toThrow()

    // Exploit 2a/b: Direct INSERT and DELETE on public.patch_stars MUST be rejected (42501)
    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(`insert into public.patch_stars (patch_id, owner_id) values ($1::uuid, $2)`, [
          basePatch.id,
          userB,
        ])
      )
    ).rejects.toThrow()
    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(`delete from public.patch_stars where patch_id = $1::uuid`, [basePatch.id])
      )
    ).rejects.toThrow()

    // Exploit 2c: Direct INSERT into public.studios MUST be rejected (42501)
    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(
          `insert into public.studios (slug, name, invite_code, owner_id) values ('bad', 'Bad', 'GROVE-000000', $1)`,
          [userB]
        )
      )
    ).rejects.toThrow()

    // Exploit 3a: Zero-vector RPC creation MUST be rejected
    await expect(
      asRole(db, 'authenticated', userA, (tx) =>
        tx.query(
          `select * from public.create_root_patch('Zero Vec', '', 'bass', '{}', 'Maya', $1::jsonb, $2, $3::jsonb, true, null)`,
          [JSON.stringify(basePatch.params), zeroVec, JSON.stringify(fp.axes)]
        )
      )
    ).rejects.toThrow()

    // Exploit 3b: Malformed null-step params payload MUST be rejected by private.is_valid_synth_params()
    const badNullSteps = {
      ...basePatch.params,
      steps: Array(16).fill(null),
    }
    await expect(
      asRole(db, 'authenticated', userA, (tx) =>
        tx.query(
          `select * from public.create_root_patch('Bad Steps', '', 'bass', '{}', 'Maya', $1::jsonb, $2, $3::jsonb, true, null)`,
          [JSON.stringify(badNullSteps), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes)]
        )
      )
    ).rejects.toThrow()

    // Exploit 4: Studio invite_code tamper MUST be rejected, while name update works for owner
    const studio = await asRole(db, 'authenticated', userA, async (tx) => {
      const r = await tx.query<{ id: string; invite_code: string }>(
        `select id, invite_code from public.create_studio('NDA OST Room', 'Confidential', 'Maya')`
      )
      return r.rows[0]
    })

    await expect(
      asRole(db, 'authenticated', userA, (tx) =>
        tx.query(`update public.studios set invite_code = 'HACKED-123' where id = $1::uuid`, [
          studio.id,
        ])
      )
    ).rejects.toThrow()

    await asRole(db, 'authenticated', userA, (tx) =>
      tx.query(`update public.studios set description = 'Updated confidential cues' where id = $1::uuid`, [
        studio.id,
      ])
    )

    const studioPatch = await asRole(db, 'authenticated', userA, async (tx) => {
      const r = await tx.query<{ id: string }>(
        `select id from public.create_root_patch(
          'NDA Boss Theme', 'Confidential cue', 'pad', array['nda'],
          'Maya', $1::jsonb, $2, $3::jsonb, false, $4::uuid
        )`,
        [JSON.stringify(basePatch.params), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes), studio.id]
      )
      return r.rows[0]
    })

    // Exploit 5: Private draft + private fork of public patch MUST NOT leak into anon atlas_summary
    const sumBefore = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ atlas_summary: Record<string, number> }>('select public.atlas_summary()')
      return r.rows[0].atlas_summary
    })
    await asRole(db, 'authenticated', userA, (tx) =>
      tx.query(
        `select id from public.fork_patch(
          $1::uuid, 'Private Experiment', '', 'bass', '{}', 'Maya',
          $2::jsonb, '{}'::jsonb, $3, $4::jsonb, false, null
        )`,
        [basePatch.id, JSON.stringify(basePatch.params), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes)]
      )
    )
    const sumAfter = await asRole(db, 'anon', null, async (tx) => {
      const r = await tx.query<{ atlas_summary: Record<string, number> }>('select public.atlas_summary()')
      return r.rows[0].atlas_summary
    })
    expect(sumAfter.public_patches).toBe(15)
    expect(sumAfter.total_forks).toBe(sumBefore.total_forks)

    // User B joins studio A and also owns studio B, then attempts BOTH public exfiltration AND cross-studio leak
    await asRole(db, 'authenticated', userB, (tx) =>
      tx.query('select * from public.join_studio_by_code($1, $2)', [studio.invite_code, 'Sam'])
    )
    const studioB = await asRole(db, 'authenticated', userB, async (tx) => {
      const r = await tx.query<{ id: string }>(
        `select id from public.create_studio('Sam Private Room', '', 'Sam')`
      )
      return r.rows[0]
    })

    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(
          `select * from public.fork_patch(
            $1::uuid, 'Leaked Public Fork', '', 'pad', '{}', 'Sam',
            $2::jsonb, '{}'::jsonb, $3, $4::jsonb, true, null
          )`,
          [studioPatch.id, JSON.stringify(basePatch.params), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes)]
        )
      )
    ).rejects.toThrow()

    await expect(
      asRole(db, 'authenticated', userB, (tx) =>
        tx.query(
          `select * from public.fork_patch(
            $1::uuid, 'Cross Studio Leak', '', 'pad', '{}', 'Sam',
            $2::jsonb, '{}'::jsonb, $3, $4::jsonb, false, $5::uuid
          )`,
          [studioPatch.id, JSON.stringify(basePatch.params), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes), studioB.id]
        )
      )
    ).rejects.toThrow()

    // Same-studio private fork by collaborator B succeeds & stays hidden from stranger C and anon
    const safeFork = await asRole(db, 'authenticated', userB, async (tx) => {
      const r = await tx.query<{ id: string }>(
        `select id from public.fork_patch(
          $1::uuid, 'NDA Boss V2', '', 'pad', '{}', 'Sam',
          $2::jsonb, '{}'::jsonb, $3, $4::jsonb, false, $5::uuid
        )`,
        [studioPatch.id, JSON.stringify(basePatch.params), vectorToPgLiteral(fp.vector), JSON.stringify(fp.axes), studio.id]
      )
      return r.rows[0]
    })
    expect(safeFork.id).toBeTruthy()

    const seenByC = await asRole(db, 'authenticated', userC, (tx) =>
      tx.query('select id from public.patches where id = $1::uuid', [safeFork.id])
    )
    expect(seenByC.rows).toHaveLength(0)

    // Exploit 6: Studio owner cannot lock themselves out by deleting their own owner row
    const ownerSelfDel = await asRole(db, 'authenticated', userA, (tx) =>
      tx.query('delete from public.studio_members where studio_id = $1::uuid and user_id = $2 returning user_id', [
        studio.id,
        userA,
      ])
    )
    expect(ownerSelfDel.rows).toHaveLength(0)

    // Collaborator B CAN leave cleanly via SECURITY INVOKER leave_studio RPC
    const left = await asRole(db, 'authenticated', userB, async (tx) => {
      const r = await tx.query<{ leave_studio: boolean }>('select public.leave_studio($1::uuid)', [
        studio.id,
      ])
      return r.rows[0].leave_studio
    })
    expect(left).toBe(true)

    // Atomic star toggling works cleanly
    const starOn = await asRole(db, 'authenticated', userB, async (tx) => {
      const r = await tx.query<{ toggle_patch_star: { starred: boolean; star_count: number } }>(
        'select public.toggle_patch_star($1::uuid)',
        [basePatch.id]
      )
      return r.rows[0].toggle_patch_star
    })
    expect(starOn.starred).toBe(true)
    expect(starOn.star_count).toBe(1)
  })
})
