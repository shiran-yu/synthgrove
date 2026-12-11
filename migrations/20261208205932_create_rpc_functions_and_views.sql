-- create rpc functions and views
-- All functions set search_path = '' and fully qualify extensions.* operators.
-- Read RPCs run SECURITY INVOKER under PostgreSQL RLS; write/counter RPCs use
-- tightly scoped SECURITY DEFINER functions with explicit auth.uid(), visibility,
-- and non-zero vector-norm validation.

-- ---------------------------------------------------------------------------
-- 1. Security-Invoker Directory View
-- ---------------------------------------------------------------------------
create view public.patch_directory
with (security_invoker = true) as
select
  id,
  slug,
  owner_id,
  author_name,
  title,
  description,
  category,
  tags,
  parent_id,
  root_id,
  lineage::text as lineage,
  generation,
  studio_id,
  is_public,
  is_system,
  params,
  param_diff,
  timbre_axes,
  play_count,
  fork_count,
  star_count,
  created_at,
  updated_at
from public.patches;

grant select on public.patch_directory to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. pgvector Acoustic Similarity Search (SECURITY INVOKER -> respects RLS)
-- ---------------------------------------------------------------------------
create function public.find_similar_patches(
  query_vec text,
  exclude_id uuid default null,
  match_limit integer default 8
)
returns table (
  id uuid,
  slug text,
  owner_id text,
  author_name text,
  title text,
  description text,
  category text,
  tags text[],
  parent_id uuid,
  root_id uuid,
  lineage text,
  generation integer,
  studio_id uuid,
  is_public boolean,
  is_system boolean,
  params jsonb,
  param_diff jsonb,
  timbre_axes jsonb,
  play_count integer,
  fork_count integer,
  star_count integer,
  created_at timestamptz,
  updated_at timestamptz,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select query_vec::extensions.vector(32) as vec
  ),
  scored as (
    select
      p.*,
      (p.acoustic_vec operator(extensions.<=>) q.vec) as cos_dist
    from public.patches p
    cross join q
    where (exclude_id is null or p.id <> exclude_id)
      and (q.vec operator(extensions.<#>) q.vec) < -0.0001
    order by p.acoustic_vec operator(extensions.<=>) q.vec asc, p.id asc
    limit greatest(1, least(coalesce(match_limit, 8), 32))
  )
  select
    s.id,
    s.slug,
    s.owner_id,
    s.author_name,
    s.title,
    s.description,
    s.category,
    s.tags,
    s.parent_id,
    s.root_id,
    s.lineage::text as lineage,
    s.generation,
    s.studio_id,
    s.is_public,
    s.is_system,
    s.params,
    s.param_diff,
    s.timbre_axes,
    s.play_count,
    s.fork_count,
    s.star_count,
    s.created_at,
    s.updated_at,
    case
      when s.cos_dist is null or s.cos_dist <> s.cos_dist then 0.0::double precision
      else greatest(0.0::double precision, least(1.0::double precision, 1.0 - s.cos_dist))
    end as similarity
  from scored s;
$$;

revoke all on function public.find_similar_patches(text, uuid, integer) from public;
grant execute on function public.find_similar_patches(text, uuid, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Hybrid Reciprocal Rank Fusion Search (SECURITY INVOKER under RLS)
--    Combines tsvector full-text ranking, pg_trgm word similarity (escaped
--    ILIKE + tag matching), and direct pgvector HNSW (<=>) top-K retrieval.
-- ---------------------------------------------------------------------------
create function public.search_patches(
  query_text text default '',
  query_vec text default null,
  category_filter text default null,
  match_limit integer default 24
)
returns table (
  id uuid,
  slug text,
  owner_id text,
  author_name text,
  title text,
  description text,
  category text,
  tags text[],
  parent_id uuid,
  root_id uuid,
  lineage text,
  generation integer,
  studio_id uuid,
  is_public boolean,
  is_system boolean,
  params jsonb,
  param_diff jsonb,
  timbre_axes jsonb,
  play_count integer,
  fork_count integer,
  star_count integer,
  created_at timestamptz,
  updated_at timestamptz,
  rrf_score double precision,
  text_rank double precision,
  trgm_sim double precision,
  vec_sim double precision
)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_qtext text := trim(coalesce(query_text, ''));
  v_qesc text := replace(replace(replace(trim(coalesce(query_text, '')), '\', '\\'), '%', '\%'), '_', '\_');
  v_cat text := nullif(trim(coalesce(category_filter, '')), '');
  v_qvec extensions.vector(32) := null;
  v_has_vec boolean := false;
begin
  perform pg_catalog.set_config('pg_trgm.word_similarity_threshold', '0.35', true);

  if query_vec is not null and trim(query_vec) <> '' then
    v_qvec := query_vec::extensions.vector(32);
    if (v_qvec operator(extensions.<#>) v_qvec) < -0.0001 then
      v_has_vec := true;
    end if;
  end if;

  return query
  with text_hits as (
    select
      p.id,
      ts_rank_cd(p.search_tsv, websearch_to_tsquery('english', v_qtext))::double precision as t_rank,
      row_number() over (
        order by ts_rank_cd(p.search_tsv, websearch_to_tsquery('english', v_qtext)) desc, p.star_count desc, p.id asc
      ) as r_text
    from public.patches p
    where v_qtext <> ''
      and (v_cat is null or p.category = v_cat)
      and p.search_tsv @@ websearch_to_tsquery('english', v_qtext)
    limit 60
  ),
  trgm_hits as (
    select
      p.id,
      extensions.word_similarity(v_qtext, p.title)::double precision as g_sim,
      row_number() over (
        order by extensions.word_similarity(v_qtext, p.title) desc, p.star_count desc, p.id asc
      ) as r_trgm
    from public.patches p
    where v_qtext <> ''
      and (v_cat is null or p.category = v_cat)
      and (
        v_qtext operator(extensions.<%) p.title
        or (char_length(v_qtext) >= 2 and p.title ilike '%' || v_qesc || '%' escape '\')
        or exists (
          select 1 from unnest(p.tags) as tg where tg ilike '%' || v_qesc || '%' escape '\'
        )
      )
    limit 60
  ),
  -- Direct scalar v_qvec predicate lets PostgreSQL plan HNSW Index Scan at scale
  vec_hits as (
    select
      p.id,
      case
        when (p.acoustic_vec operator(extensions.<=>) v_qvec) is null
          or (p.acoustic_vec operator(extensions.<=>) v_qvec) <> (p.acoustic_vec operator(extensions.<=>) v_qvec)
        then 0.0::double precision
        else greatest(0.0::double precision, least(1.0::double precision, 1.0 - (p.acoustic_vec operator(extensions.<=>) v_qvec)))
      end as v_sim,
      row_number() over (
        order by p.acoustic_vec operator(extensions.<=>) v_qvec asc, p.id asc
      ) as r_vec
    from public.patches p
    where v_has_vec
      and (v_cat is null or p.category = v_cat)
    order by p.acoustic_vec operator(extensions.<=>) v_qvec asc
    limit 60
  ),
  browse_hits as (
    select p.id
    from public.patches p
    where v_qtext = ''
      and not v_has_vec
      and (v_cat is null or p.category = v_cat)
    order by p.star_count desc, p.created_at desc, p.id asc
    limit 60
  ),
  candidate_ids as (
    select th_c.id as patch_id from text_hits th_c
    union
    select gh_c.id as patch_id from trgm_hits gh_c
    union
    select vh_c.id as patch_id from vec_hits vh_c where v_qtext = ''
    union
    select bh_c.id as patch_id from browse_hits bh_c
  )
  select
    p.id,
    p.slug,
    p.owner_id,
    p.author_name,
    p.title,
    p.description,
    p.category,
    p.tags,
    p.parent_id,
    p.root_id,
    p.lineage::text as lineage,
    p.generation,
    p.studio_id,
    p.is_public,
    p.is_system,
    p.params,
    p.param_diff,
    p.timbre_axes,
    p.play_count,
    p.fork_count,
    p.star_count,
    p.created_at,
    p.updated_at,
    (
      coalesce(1.0 / (20.0 + th.r_text), 0.0)
      + coalesce(1.0 / (25.0 + gh.r_trgm), 0.0)
      + coalesce(1.0 / (15.0 + vh.r_vec), 0.0)
      + (p.star_count::double precision / 10000.0)
    )::double precision as rrf_score,
    coalesce(th.t_rank, 0.0::double precision) as text_rank,
    coalesce(gh.g_sim, 0.0::double precision) as trgm_sim,
    coalesce(vh.v_sim, 0.0::double precision) as vec_sim
  from candidate_ids c
  join public.patches p on p.id = c.patch_id
  left join text_hits th on th.id = p.id
  left join trgm_hits gh on gh.id = p.id
  left join vec_hits vh on vh.id = p.id
  order by rrf_score desc, p.star_count desc, p.created_at desc, p.id asc
  limit greatest(1, least(coalesce(match_limit, 24), 60));
end;
$$;

revoke all on function public.search_patches(text, text, text, integer) from public;
grant execute on function public.search_patches(text, text, text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. ltree Living Genealogy Tree Query (SECURITY INVOKER; B-tree root_id + ltree ordering)
-- ---------------------------------------------------------------------------
create function public.get_patch_tree(target_id uuid)
returns table (
  id uuid,
  slug text,
  owner_id text,
  author_name text,
  title text,
  description text,
  category text,
  tags text[],
  parent_id uuid,
  root_id uuid,
  lineage text,
  generation integer,
  studio_id uuid,
  is_public boolean,
  is_system boolean,
  params jsonb,
  param_diff jsonb,
  timbre_axes jsonb,
  play_count integer,
  fork_count integer,
  star_count integer,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with target as (
    select
      coalesce(root_id, id) as tree_root_id,
      extensions.subpath(lineage, 0, 1) as root_path
    from public.patches
    where id = target_id
    limit 1
  )
  select
    p.id,
    p.slug,
    p.owner_id,
    p.author_name,
    p.title,
    p.description,
    p.category,
    p.tags,
    p.parent_id,
    p.root_id,
    p.lineage::text as lineage,
    p.generation,
    p.studio_id,
    p.is_public,
    p.is_system,
    p.params,
    p.param_diff,
    p.timbre_axes,
    p.play_count,
    p.fork_count,
    p.star_count,
    p.created_at,
    p.updated_at
  from public.patches p
  join target t
    on p.root_id = t.tree_root_id
   and p.lineage operator(extensions.<@) t.root_path
  order by extensions.nlevel(p.lineage) asc, p.lineage asc, p.created_at asc, p.id asc;
$$;

revoke all on function public.get_patch_tree(uuid) from public;
grant execute on function public.get_patch_tree(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Transactional Create Root Patch & Fork Patch (with ltree + vector + RLS checks)
-- ---------------------------------------------------------------------------
create function public.create_root_patch(
  p_title text,
  p_description text,
  p_category text,
  p_tags text[],
  p_author_name text,
  p_params jsonb,
  p_acoustic_vec text,
  p_timbre_axes jsonb,
  p_is_public boolean default true,
  p_studio_id uuid default null
)
returns public.patches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text;
  v_new_id uuid := gen_random_uuid();
  v_short text := substr(replace(v_new_id::text, '-', ''), 1, 6);
  v_clean text;
  v_label text;
  v_slug text;
  v_vec extensions.vector(32);
  v_is_public boolean := coalesce(p_is_public, true);
  v_row public.patches;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required to create a patch' using errcode = '42501';
  end if;

  if p_studio_id is not null then
    if v_is_public then
      raise exception 'Studio patches must remain private (is_public = false)' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.studio_members m
      where m.studio_id = p_studio_id and m.user_id = v_uid
    ) then
      raise exception 'You are not a member of that studio' using errcode = '42501';
    end if;
  end if;

  v_vec := p_acoustic_vec::extensions.vector(32);
  if not ((v_vec operator(extensions.<#>) v_vec) < -0.0001) then
    raise exception 'Acoustic vector must be finite and non-zero' using errcode = '22023';
  end if;

  v_clean := trim(both '_' from regexp_replace(lower(coalesce(p_title, 'patch')), '[^a-z0-9]+', '_', 'g'));
  if v_clean = '' then
    v_clean := 'patch';
  end if;
  v_label := left(v_clean, 24) || '_' || v_short;
  v_slug := replace(v_label, '_', '-');

  insert into public.patches (
    id, slug, owner_id, author_name, title, description, category, tags,
    parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
    params, param_diff, acoustic_vec, timbre_axes
  ) values (
    v_new_id,
    v_slug,
    v_uid,
    coalesce(nullif(trim(p_author_name), ''), 'SynthGrove Builder'),
    trim(p_title),
    coalesce(p_description, ''),
    p_category,
    coalesce(p_tags, '{}'),
    null,
    v_new_id,
    extensions.text2ltree(v_label),
    0,
    p_studio_id,
    v_is_public,
    false,
    p_params,
    '{}'::jsonb,
    v_vec,
    p_timbre_axes
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_root_patch(text, text, text, text[], text, jsonb, text, jsonb, boolean, uuid) from public, anon;
grant execute on function public.create_root_patch(text, text, text, text[], text, jsonb, text, jsonb, boolean, uuid) to authenticated;

create function public.fork_patch(
  p_parent_id uuid,
  p_title text,
  p_description text,
  p_category text,
  p_tags text[],
  p_author_name text,
  p_params jsonb,
  p_param_diff jsonb,
  p_acoustic_vec text,
  p_timbre_axes jsonb,
  p_is_public boolean default true,
  p_studio_id uuid default null
)
returns public.patches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text;
  v_parent public.patches;
  v_new_id uuid := gen_random_uuid();
  v_short text := substr(replace(v_new_id::text, '-', ''), 1, 6);
  v_clean text;
  v_label text;
  v_slug text;
  v_lineage extensions.ltree;
  v_vec extensions.vector(32);
  v_is_public boolean := coalesce(p_is_public, true);
  v_row public.patches;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required to fork a patch' using errcode = '42501';
  end if;

  select * into v_parent
  from public.patches p
  where p.id = p_parent_id
    and (
      p.is_public = true
      or p.owner_id = v_uid
      or (
        p.studio_id is not null
        and exists (
          select 1 from public.studio_members m
          where m.studio_id = p.studio_id and m.user_id = v_uid
        )
      )
    );

  if not found then
    raise exception 'Parent patch not found or not accessible' using errcode = '42501';
  end if;

  -- Prevent exfiltrating private/studio ancestors into the public atlas or another studio
  if v_parent.is_public = false and v_is_public = true then
    raise exception 'Cannot publish a public fork of a private or studio patch' using errcode = '42501';
  end if;
  if v_parent.studio_id is not null and (p_studio_id is null or p_studio_id <> v_parent.studio_id) then
    raise exception 'Studio patches can only be forked inside the same studio' using errcode = '42501';
  end if;

  if p_studio_id is not null then
    if v_is_public then
      raise exception 'Studio patches must remain private (is_public = false)' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.studio_members m
      where m.studio_id = p_studio_id and m.user_id = v_uid
    ) then
      raise exception 'You are not a member of that studio' using errcode = '42501';
    end if;
  end if;

  v_vec := p_acoustic_vec::extensions.vector(32);
  if not ((v_vec operator(extensions.<#>) v_vec) < -0.0001) then
    raise exception 'Acoustic vector must be finite and non-zero' using errcode = '22023';
  end if;

  v_clean := trim(both '_' from regexp_replace(lower(coalesce(p_title, 'fork')), '[^a-z0-9]+', '_', 'g'));
  if v_clean = '' then
    v_clean := 'fork';
  end if;
  v_label := left(v_clean, 24) || '_' || v_short;
  v_slug := replace(v_label, '_', '-');
  v_lineage := v_parent.lineage operator(extensions.||) extensions.text2ltree(v_label);

  insert into public.patches (
    id, slug, owner_id, author_name, title, description, category, tags,
    parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
    params, param_diff, acoustic_vec, timbre_axes
  ) values (
    v_new_id,
    v_slug,
    v_uid,
    coalesce(nullif(trim(p_author_name), ''), 'SynthGrove Builder'),
    trim(p_title),
    coalesce(p_description, ''),
    p_category,
    coalesce(p_tags, '{}'),
    v_parent.id,
    coalesce(v_parent.root_id, v_parent.id),
    v_lineage,
    v_parent.generation + 1,
    p_studio_id,
    v_is_public,
    false,
    p_params,
    coalesce(p_param_diff, '{}'::jsonb),
    v_vec,
    p_timbre_axes
  )
  returning * into v_row;

  -- Only increment public parent fork_count on public forks (zero private-activity side channel)
  if v_is_public or v_parent.is_public = false then
    update public.patches
    set fork_count = fork_count + 1, updated_at = now()
    where id = v_parent.id;
  end if;

  return v_row;
end;
$$;

revoke all on function public.fork_patch(uuid, text, text, text, text[], text, jsonb, jsonb, text, jsonb, boolean, uuid) from public, anon;
grant execute on function public.fork_patch(uuid, text, text, text, text[], text, jsonb, jsonb, text, jsonb, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Collaborative Studios RPCs (Invite-code gated membership + leave)
-- ---------------------------------------------------------------------------
create function public.create_studio(
  p_name text,
  p_description text default '',
  p_display_name text default 'Studio Founder'
)
returns public.studios
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text;
  v_id uuid := gen_random_uuid();
  v_short text := substr(replace(v_id::text, '-', ''), 1, 6);
  v_slug text;
  v_code text;
  v_row public.studios;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required to create a studio' using errcode = '42501';
  end if;

  v_slug := trim(both '-' from regexp_replace(lower(coalesce(p_name, 'studio')), '[^a-z0-9]+', '-', 'g')) || '-' || v_short;
  v_code := 'GROVE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.studios (id, slug, name, description, invite_code, owner_id)
  values (v_id, v_slug, trim(p_name), coalesce(p_description, ''), v_code, v_uid)
  returning * into v_row;

  insert into public.studio_members (studio_id, user_id, display_name, role)
  values (v_id, v_uid, coalesce(nullif(trim(p_display_name), ''), 'Studio Founder'), 'owner');

  return v_row;
end;
$$;

revoke all on function public.create_studio(text, text, text) from public, anon;
grant execute on function public.create_studio(text, text, text) to authenticated;

create function public.join_studio_by_code(
  p_invite_code text,
  p_display_name text default 'Collaborator'
)
returns public.studios
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text;
  v_row public.studios;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required to join a studio' using errcode = '42501';
  end if;

  select * into v_row
  from public.studios s
  where upper(s.invite_code) = upper(trim(coalesce(p_invite_code, '')));

  if not found then
    raise exception 'Invalid studio invite code' using errcode = 'P0002';
  end if;

  insert into public.studio_members (studio_id, user_id, display_name, role)
  values (v_row.id, v_uid, coalesce(nullif(trim(p_display_name), ''), 'Collaborator'), 'collaborator')
  on conflict (studio_id, user_id) do nothing;

  return v_row;
end;
$$;

revoke all on function public.join_studio_by_code(text, text) from public, anon;
grant execute on function public.join_studio_by_code(text, text) to authenticated;

create function public.leave_studio(p_studio_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid text;
  v_deleted integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.studio_members
  where studio_id = p_studio_id
    and user_id = v_uid
    and role <> 'owner';

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.leave_studio(uuid) from public, anon;
grant execute on function public.leave_studio(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Stars, Plays & Public-Only Atlas Summary RPCs
-- ---------------------------------------------------------------------------
create function public.toggle_patch_star(p_patch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text;
  v_exists boolean;
  v_count integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required to star a patch' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.patches p
    where p.id = p_patch_id
      and (
        p.is_public = true
        or p.owner_id = v_uid
        or (
          p.studio_id is not null
          and exists (
            select 1 from public.studio_members m
            where m.studio_id = p.studio_id and m.user_id = v_uid
          )
        )
      )
  ) then
    raise exception 'Patch not found or not accessible' using errcode = '42501';
  end if;

  select exists (
    select 1 from public.patch_stars where patch_id = p_patch_id and owner_id = v_uid
  ) into v_exists;

  if v_exists then
    delete from public.patch_stars where patch_id = p_patch_id and owner_id = v_uid;
    update public.patches
    set star_count = greatest(0, star_count - 1)
    where id = p_patch_id
    returning star_count into v_count;
    return jsonb_build_object('starred', false, 'star_count', v_count);
  else
    insert into public.patch_stars (patch_id, owner_id) values (p_patch_id, v_uid);
    update public.patches
    set star_count = star_count + 1
    where id = p_patch_id
    returning star_count into v_count;
    return jsonb_build_object('starred', true, 'star_count', v_count);
  end if;
end;
$$;

revoke all on function public.toggle_patch_star(uuid) from public, anon;
grant execute on function public.toggle_patch_star(uuid) to authenticated;

create function public.record_patch_play(p_patch_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.patches
  set play_count = play_count + 1
  where id = p_patch_id and is_public = true
  returning play_count into v_count;

  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.record_patch_play(uuid) from public;
grant execute on function public.record_patch_play(uuid) to anon, authenticated;

-- Returns strictly public aggregate statistics under RLS (SECURITY INVOKER, zero private leakage)
create function public.atlas_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'public_patches', count(*)::integer,
    'root_trees', count(*) filter (where generation = 0)::integer,
    'max_generation', coalesce(max(generation), 0)::integer,
    'total_forks', coalesce(sum(fork_count), 0)::integer,
    'total_stars', coalesce(sum(star_count), 0)::integer,
    'total_plays', coalesce(sum(play_count), 0)::integer
  )
  from public.patches
  where is_public = true;
$$;

revoke all on function public.atlas_summary() from public;
grant execute on function public.atlas_summary() to anon, authenticated;
