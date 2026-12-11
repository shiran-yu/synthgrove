-- init extensions and core tables
-- AWS Amplify Gen 3 PostgreSQL 17 schema for SynthGrove
-- Extensions (all on Amplify Gen 3 allowlist: vector, ltree, pg_trgm)

create extension if not exists "vector" with schema extensions cascade;
create extension if not exists "ltree" with schema extensions cascade;
create extension if not exists "pg_trgm" with schema extensions cascade;

-- Private schema for SECURITY DEFINER RLS helpers (not served by /rest/rpc)
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Profiles (created lazily on sign-up; Amplify Gen 3 disallows triggers on auth."user")
-- ---------------------------------------------------------------------------
create table public.profiles (
  id text primary key default auth.uid(),
  handle text unique not null,
  display_name text not null,
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_all" on public.profiles
  for select to anon, authenticated
  using (true);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "profiles_delete_own" on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = id);

grant select on public.profiles to anon, authenticated;
grant insert, update, delete on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Collaborative Studios ("Jam Rooms") & Membership
-- ---------------------------------------------------------------------------
create table public.studios (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null check (char_length(trim(name)) between 2 and 80),
  description text not null default '',
  invite_code text unique not null,
  owner_id text not null default auth.uid(),
  created_at timestamptz not null default now()
);

create index studios_owner_idx on public.studios (owner_id);

create table public.studio_members (
  studio_id uuid not null references public.studios(id) on delete cascade,
  user_id text not null default auth.uid(),
  display_name text not null,
  role text not null default 'collaborator' check (role in ('owner', 'collaborator')),
  joined_at timestamptz not null default now(),
  primary key (studio_id, user_id)
);

-- PK (studio_id, user_id) already indexes studio_id; add index on user_id for membership lookup
create index studio_members_user_idx on public.studio_members (user_id);

-- Non-recursive membership helper in private schema (avoids RLS 42P17 recursion)
create function private.my_studio_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select studio_id
  from public.studio_members
  where user_id = (select auth.uid())
$$;

revoke all on function private.my_studio_ids() from public, anon;
grant execute on function private.my_studio_ids() to authenticated;

alter table public.studios enable row level security;

create policy "studios_select_member" on public.studios
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or id in (select private.my_studio_ids())
  );

create policy "studios_update_own" on public.studios
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "studios_delete_own" on public.studios
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Creating a studio happens exclusively via public.create_studio() so every studio
-- gets a generated GROVE-XXXXXX invite code and atomic owner membership row.
-- Column-scoped UPDATE lets owners edit name/description without mutating invite_code/slug.
grant select, delete on public.studios to authenticated;
grant update (name, description) on public.studios to authenticated;

alter table public.studio_members enable row level security;

create policy "studio_members_select_member" on public.studio_members
  for select to authenticated
  using (studio_id in (select private.my_studio_ids()));

-- Collaborators can leave (or be removed by owner), but owners cannot remove
-- themselves and orphan their own studio (owners delete the studio instead).
create policy "studio_members_delete_collaborator" on public.studio_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (
      user_id = (select auth.uid())
      or studio_id in (select s.id from public.studios s where s.owner_id = (select auth.uid()))
    )
  );

grant select, delete on public.studio_members to authenticated;

-- Validate synth patch JSONB schema & all 16 sequencer steps so malformed REST/RPC
-- payloads (e.g. null steps) can never crash the browser SynthRack.
create function private.is_valid_synth_params(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    p is not null
    and jsonb_typeof(p) = 'object'
    and jsonb_typeof(p->'osc1Wave') = 'string'
    and jsonb_typeof(p->'filterType') = 'string'
    and jsonb_typeof(p->'filterCutoff') = 'number'
    and jsonb_typeof(p->'ampAttack') = 'number'
    and jsonb_typeof(p->'bpm') = 'number'
    and jsonb_typeof(p->'steps') = 'array'
    and jsonb_array_length(p->'steps') = 16
    and not exists (
      select 1
      from jsonb_array_elements(p->'steps') as st
      where jsonb_typeof(st) is distinct from 'object'
         or jsonb_typeof(st->'active') is distinct from 'boolean'
         or jsonb_typeof(st->'note') is distinct from 'number'
         or jsonb_typeof(st->'velocity') is distinct from 'number'
         or (st ? 'accent' and jsonb_typeof(st->'accent') is distinct from 'boolean')
    );
$$;

-- ---------------------------------------------------------------------------
-- 3. Patches (Synth Graphs + ltree Genealogy + pgvector 32-D Acoustic Vectors)
-- ---------------------------------------------------------------------------
create table public.patches (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  owner_id text not null default auth.uid(),
  author_name text not null default 'Anonymous Synthist',
  title text not null check (char_length(trim(title)) between 2 and 90),
  description text not null default '',
  category text not null check (category in ('bass', 'lead', 'pad', 'pluck', 'keys', 'fx', 'arp')),
  tags text[] not null default '{}',
  parent_id uuid references public.patches(id) on delete set null,
  root_id uuid references public.patches(id) on delete set null,
  lineage extensions.ltree not null,
  generation integer not null default 0 check (generation >= 0),
  studio_id uuid references public.studios(id) on delete set null,
  is_public boolean not null default true,
  is_system boolean not null default false,
  params jsonb not null constraint patches_valid_params_chk check (private.is_valid_synth_params(params)),
  param_diff jsonb not null default '{}'::jsonb,
  acoustic_vec extensions.vector(32) not null,
  timbre_axes jsonb not null,
  search_tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(category, '')), 'B')
    || setweight(to_tsvector('english', coalesce(description, '')), 'C')
    || setweight(to_tsvector('english', coalesce(author_name, '')), 'D')
  ) stored,
  play_count integer not null default 0 check (play_count >= 0),
  fork_count integer not null default 0 check (fork_count >= 0),
  star_count integer not null default 0 check (star_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint patches_studio_must_be_private check (not (studio_id is not null and is_public = true))
);

create index patches_owner_idx on public.patches (owner_id);
create index patches_parent_idx on public.patches (parent_id);
create index patches_root_idx on public.patches (root_id);
create index patches_studio_idx on public.patches (studio_id);
create index patches_public_created_idx on public.patches (is_public, created_at desc, id desc);
create index patches_lineage_gist_idx on public.patches using gist (lineage);
create index patches_acoustic_hnsw_idx on public.patches using hnsw (acoustic_vec extensions.vector_cosine_ops);
create index patches_search_tsv_gin_idx on public.patches using gin (search_tsv);
create index patches_title_trgm_idx on public.patches using gin (title extensions.gin_trgm_ops);

alter table public.patches enable row level security;

-- Separate non-overlapping policies for anon vs authenticated (zero overlapping permissive policies)
create policy "patches_select_anon" on public.patches
  for select to anon
  using (is_public = true);

create policy "patches_select_auth" on public.patches
  for select to authenticated
  using (
    is_public = true
    or owner_id = (select auth.uid())
    or (studio_id is not null and studio_id in (select private.my_studio_ids()))
  );

create policy "patches_delete_own" on public.patches
  for delete to authenticated
  using (
    owner_id = (select auth.uid())
    and is_system = false
  );

-- Direct INSERT/UPDATE are withheld from authenticated so counters (star_count, fork_count,
-- play_count), ltree lineage integrity, studio privacy, and non-zero pgvector norms are
-- enforced exclusively by create_root_patch() and fork_patch() RPCs.
grant select on public.patches to anon, authenticated;
grant delete on public.patches to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Patch Stars (Owner-only reads; mutations strictly via toggle_patch_star RPC)
-- ---------------------------------------------------------------------------
create table public.patch_stars (
  patch_id uuid not null references public.patches(id) on delete cascade,
  owner_id text not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (patch_id, owner_id)
);

-- PK (patch_id, owner_id) already indexes patch_id; index owner_id for per-user lookup
create index patch_stars_owner_idx on public.patch_stars (owner_id);

alter table public.patch_stars enable row level security;

create policy "patch_stars_select_own" on public.patch_stars
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- Direct INSERT/DELETE withheld to prevent counter drain/inflation and private UUID probing.
grant select on public.patch_stars to authenticated;
