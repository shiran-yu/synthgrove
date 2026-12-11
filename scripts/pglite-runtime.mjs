import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { ltree } from '@electric-sql/pglite/contrib/ltree'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { vector } from '@electric-sql/pglite-pgvector'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations')

/**
 * Create a PGlite (PostgreSQL 19.0 WASM) instance configured to mirror AWS Amplify Gen 3's
 * managed PostgreSQL 17 backend environment (roles `anon` and `authenticated`, `auth.uid()`,
 * `extensions` schema, `vector`, `ltree`, `pg_trgm`) and execute every SQL file
 * in `migrations/` in exact filename order.
 */
export async function createAmplifyCompatibleDb(dataDir) {
  const db = new PGlite({
    dataDir,
    extensions: {
      vector,
      ltree,
      pg_trgm,
    },
  })

  await db.waitReady

  // Bootstrap Amplify Gen 3 platform schemas, roles, and auth.uid() helper
  await db.exec(`
    create schema if not exists auth;
    create schema if not exists extensions;

    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then
        create role anon nologin noinherit;
      end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then
        create role authenticated nologin noinherit;
      end if;
    end $$;

    grant usage on schema public to anon, authenticated;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema extensions to anon, authenticated;

    create or replace function auth.uid()
    returns text
    language sql
    stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')
    $$;

    grant execute on function auth.uid() to anon, authenticated;

    -- Local Better Auth emulation table (dev-only; Amplify Gen 3 manages auth."user" in cloud)
    create table if not exists auth."user" (
      id text primary key,
      email text unique not null,
      name text not null,
      password_hash text not null,
      email_verified boolean not null default true,
      created_at timestamptz not null default now()
    );

    create table if not exists auth.local_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
  `)

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}_.*\.sql$/.test(f))
    .sort()

  const applied = []
  for (const file of files) {
    const check = await db.query(
      'select 1 from auth.local_migrations where filename = $1',
      [file]
    )
    if (check.rows.length > 0) continue

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    await db.exec(sql)
    await db.query('insert into auth.local_migrations (filename) values ($1)', [file])
    applied.push(file)
  }

  return { db, applied, totalMigrations: files.length }
}

/**
 * Execute a callback inside a PostgreSQL transaction scoped to either `anon`
 * or `authenticated` with `request.jwt.claim.sub` set so real PostgreSQL RLS
 * policies and table grants are enforced identically to AWS Amplify Gen 3.
 */
export async function asRole(db, role, userId, fn) {
  if (role !== 'anon' && role !== 'authenticated') {
    throw new Error(`Invalid role: ${role}`)
  }
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`)
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      userId ?? '',
    ])
    return fn(tx)
  })
}
