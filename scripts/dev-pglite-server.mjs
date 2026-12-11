import http from 'node:http'
import crypto from 'node:crypto'
import { createAmplifyCompatibleDb, asRole } from './pglite-runtime.mjs'

const PORT = Number(process.env.PGLITE_PORT || 3001)
const HOST = process.env.PGLITE_HOST || '127.0.0.1'
const JWT_SECRET = crypto.randomBytes(32).toString('hex')

// In-memory session map: sessionToken -> { id, userId, email, name, expiresAt }
const sessions = new Map()

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

function signJwt(payload) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(payload))
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  return `${header}.${body}.${sig}`
}

function verifyJwt(token) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return null
  const [h, b, s] = parts
  const expected = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${h}.${b}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  if (s !== expected) return null
  try {
    const payload = JSON.parse(Buffer.from(b, 'base64url').toString('utf8'))
    if (payload.exp && payload.exp * 1000 < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 32).toString('hex')
  return `${salt}:${hash}`
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':')
  if (!salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 32).toString('hex')
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'))
}

function parseCookies(req) {
  const out = {}
  const raw = req.headers.cookie || ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx < 0) continue
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
  }
  return out
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 5_000_000) reject(new Error('PAYLOAD_TOO_LARGE'))
    })
    req.on('end', () => {
      if (!raw.trim()) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('INVALID_JSON'))
      }
    })
    req.on('error', reject)
  })
}

function setCors(req, res) {
  const origin = req.headers.origin
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*')
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
  const requestedHeaders = req.headers['access-control-request-headers']
  res.setHeader(
    'Access-Control-Allow-Headers',
    requestedHeaders ||
      'content-type, authorization, apikey, prefer, accept, accept-profile, content-profile, range, x-client-info, x-amplifygen3-locale, x-amplify-session, x-amplify-trace-id'
  )
  res.setHeader('Access-Control-Expose-Headers', 'set-auth-token, content-range, x-request-id')
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'x-request-id': crypto.randomUUID(),
    ...extraHeaders,
  })
  res.end(JSON.stringify(data))
}

function ident(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`)
  }
  return `"${name}"`
}

function getSessionFromReq(req) {
  const cookies = parseCookies(req)
  const token =
    cookies['amplifygen3.session_token'] ||
    cookies['__Host-amplifygen3.session_token'] ||
    req.headers['x-amplify-session'] ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : null)
  if (!token) return null

  const sess = sessions.get(token)
  if (sess && sess.expiresAt > Date.now()) {
    return { token, sess }
  }
  return null
}

function getCallerRole(req) {
  const authHeader = req.headers.authorization
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim()
    const payload = verifyJwt(bearer)
    if (payload?.sub) {
      return { role: 'authenticated', userId: String(payload.sub) }
    }
    // Also allow session token lookup if token mode passed session token
    const sess = sessions.get(bearer)
    if (sess && sess.expiresAt > Date.now()) {
      return { role: 'authenticated', userId: sess.userId }
    }
  }
  return { role: 'anon', userId: null }
}

function mapPgError(err) {
  const code = err?.code || '500'
  const msg = err?.message || 'Database error'
  if (code === '42501') {
    if (msg.includes('row-level security')) {
      return { status: 409, body: { code: 'WRITE_CONFLICT', message: msg, details: null, hint: null } }
    }
    return { status: 403, body: { code: '42501', message: msg, details: null, hint: null } }
  }
  if (code === '23505' || code === '23503' || code === '23P01') {
    return { status: 409, body: { code: 'WRITE_CONFLICT', message: msg, details: null, hint: null } }
  }
  if (code === 'P0002') {
    return { status: 404, body: { code: 'P0002', message: msg, details: null, hint: null } }
  }
  if (code === '42P01') {
    return { status: 404, body: { code: 'PGRST205', message: msg, details: null, hint: null } }
  }
  return { status: 400, body: { code, message: msg, details: null, hint: null } }
}

function buildWhereClause(searchParams, startIdx = 1) {
  const clauses = []
  const values = []
  let idx = startIdx
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict'])

  for (const [key, rawVal] of searchParams.entries()) {
    if (reserved.has(key)) continue
    const col = ident(key)
    const dotIdx = rawVal.indexOf('.')
    if (dotIdx < 0) continue
    const op = rawVal.slice(0, dotIdx)
    const val = rawVal.slice(dotIdx + 1)

    if (op === 'eq') {
      clauses.push(`${col} = $${idx++}`)
      values.push(val)
    } else if (op === 'neq') {
      clauses.push(`${col} <> $${idx++}`)
      values.push(val)
    } else if (op === 'gt') {
      clauses.push(`${col} > $${idx++}`)
      values.push(val)
    } else if (op === 'gte') {
      clauses.push(`${col} >= $${idx++}`)
      values.push(val)
    } else if (op === 'lt') {
      clauses.push(`${col} < $${idx++}`)
      values.push(val)
    } else if (op === 'lte') {
      clauses.push(`${col} <= $${idx++}`)
      values.push(val)
    } else if (op === 'ilike') {
      clauses.push(`${col} ilike $${idx++}`)
      values.push(val.replace(/\*/g, '%'))
    } else if (op === 'is') {
      if (val === 'null') clauses.push(`${col} is null`)
      else if (val === 'true') clauses.push(`${col} is true`)
      else if (val === 'false') clauses.push(`${col} is false`)
    } else if (op === 'in') {
      const inner = val.replace(/^\(|\)$/g, '')
      const items = inner ? inner.split(',').map((s) => s.replace(/^"|"$/g, '')) : []
      if (items.length === 0) {
        clauses.push('false')
      } else {
        const placeholders = items.map(() => `$${idx++}`).join(', ')
        clauses.push(`${col} in (${placeholders})`)
        values.push(...items)
      }
    }
  }

  return {
    whereSql: clauses.length > 0 ? `where ${clauses.join(' and ')}` : '',
    values,
    nextIdx: idx,
  }
}

function buildOrderSql(orderParam) {
  if (!orderParam) return ''
  const parts = orderParam.split(',').map((seg) => {
    const tokens = seg.trim().split('.')
    const col = ident(tokens[0])
    const dir = tokens[1] === 'desc' ? 'desc' : 'asc'
    const nulls = tokens[2] === 'nullsfirst' ? ' nulls first' : tokens[2] === 'nullslast' ? ' nulls last' : ''
    return `${col} ${dir}${nulls}`
  })
  return `order by ${parts.join(', ')}`
}

function buildSelectCols(selectParam) {
  if (!selectParam || selectParam === '*') return '*'
  return selectParam
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (c === '*' ? '*' : ident(c)))
    .join(', ')
}

export async function startPgliteServer({ port = PORT, host = HOST, dataDir } = {}) {
  const { db, applied, totalMigrations } = await createAmplifyCompatibleDb(dataDir)

  // Introspect public RPC function signatures once so /rest/rpc/<fn> binds named args cleanly
  const rpcMeta = new Map()
  const fnRows = await db.query(`
    select
      p.proname as name,
      p.proretset as returns_set,
      t.typname as return_type,
      p.proargnames as arg_names,
      pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public'
  `)

  for (const row of fnRows.rows) {
    const argTypes = []
    if (row.identity_args && row.identity_args.trim()) {
      for (const seg of row.identity_args.split(',')) {
        const parts = seg.trim().split(/\s+/)
        // Drop parameter name if present; keep full type name
        const typeStr = parts.length > 1 ? parts.slice(1).join(' ') : parts[0]
        argTypes.push(typeStr)
      }
    }
    rpcMeta.set(row.name, {
      returnsSet: row.returns_set,
      returnType: row.return_type,
      argNames: row.arg_names || [],
      argTypes,
    })
  }

  const server = http.createServer(async (req, res) => {
    setCors(req, res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`)
    const pathname = url.pathname

    try {
      // Health check
      if (pathname === '/health') {
        return sendJson(res, 200, {
          ok: true,
          engine: 'pglite-postgres-19',
          migrations: totalMigrations,
          applied,
          extensions: ['vector', 'ltree', 'pg_trgm'],
        })
      }

      // ---------------------------------------------------------------------
      // BETTER AUTH COMPATIBLE ROUTES (/auth/*)
      // ---------------------------------------------------------------------
      if (pathname === '/auth/sign-up/email' && req.method === 'POST') {
        const body = await readJsonBody(req)
        const email = String(body.email || '').trim().toLowerCase()
        const password = String(body.password || '')
        const name = String(body.name || email.split('@')[0] || 'Synthist').trim()

        if (!email || !email.includes('@')) {
          return sendJson(res, 400, { code: 'INVALID_EMAIL', message: 'Valid email is required.' })
        }
        if (password.length < 8) {
          return sendJson(res, 400, {
            code: 'PASSWORD_TOO_SHORT',
            message: 'Password must be at least 8 characters.',
          })
        }

        const existing = await db.query('select id from auth."user" where email = $1', [email])
        if (existing.rows.length > 0) {
          return sendJson(res, 422, {
            code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
            message: 'An account with this email already exists.',
          })
        }

        const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
        const pwHash = hashPassword(password)
        const createdAt = new Date().toISOString()
        await db.query(
          'insert into auth."user" (id, email, name, password_hash, email_verified) values ($1, $2, $3, $4, true)',
          [userId, email, name, pwHash]
        )

        const sessionToken = crypto.randomBytes(24).toString('hex')
        const sessionId = `ses_${crypto.randomBytes(12).toString('hex')}`
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000
        sessions.set(sessionToken, { id: sessionId, userId, email, name, createdAt, expiresAt })

        const cookie = `amplifygen3.session_token=${sessionToken}; Path=/; HttpOnly; SameSite=Lax`
        return sendJson(
          res,
          200,
          {
            token: sessionToken,
            user: {
              id: userId,
              email,
              name,
              emailVerified: true,
              createdAt,
              updatedAt: createdAt,
            },
          },
          { 'set-cookie': cookie, 'set-auth-token': sessionToken }
        )
      }

      if (pathname === '/auth/sign-in/email' && req.method === 'POST') {
        const body = await readJsonBody(req)
        const email = String(body.email || '').trim().toLowerCase()
        const password = String(body.password || '')

        const found = await db.query(
          'select id, email, name, password_hash, created_at from auth."user" where email = $1',
          [email]
        )
        const user = found.rows[0]
        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, {
            code: 'INVALID_EMAIL_OR_PASSWORD',
            message: 'Invalid email or password.',
          })
        }

        const sessionToken = crypto.randomBytes(24).toString('hex')
        const sessionId = `ses_${crypto.randomBytes(12).toString('hex')}`
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000
        const createdAt = new Date(user.created_at).toISOString()
        sessions.set(sessionToken, {
          id: sessionId,
          userId: user.id,
          email: user.email,
          name: user.name,
          createdAt,
          expiresAt,
        })

        const cookie = `amplifygen3.session_token=${sessionToken}; Path=/; HttpOnly; SameSite=Lax`
        return sendJson(
          res,
          200,
          {
            redirect: false,
            token: sessionToken,
            user: {
              id: user.id,
              email: user.email,
              name: user.name,
              emailVerified: true,
              createdAt,
              updatedAt: createdAt,
            },
          },
          { 'set-cookie': cookie, 'set-auth-token': sessionToken }
        )
      }

      if (pathname === '/auth/get-session' && req.method === 'GET') {
        const found = getSessionFromReq(req)
        if (!found) {
          return sendJson(res, 200, null)
        }
        const { token, sess } = found
        return sendJson(res, 200, {
          session: {
            id: sess.id,
            token,
            userId: sess.userId,
            expiresAt: new Date(sess.expiresAt).toISOString(),
            createdAt: sess.createdAt,
            updatedAt: sess.createdAt,
          },
          user: {
            id: sess.userId,
            email: sess.email,
            name: sess.name,
            emailVerified: true,
            createdAt: sess.createdAt,
            updatedAt: sess.createdAt,
          },
        })
      }

      if (pathname === '/auth/token' && req.method === 'GET') {
        const found = getSessionFromReq(req)
        if (!found) {
          return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'No active session' })
        }
        const { sess } = found
        const nowSec = Math.floor(Date.now() / 1000)
        const jwt = signJwt({
          sub: sess.userId,
          email: sess.email,
          name: sess.name,
          role: 'authenticated',
          iat: nowSec,
          exp: nowSec + 900,
        })
        return sendJson(res, 200, { token: jwt })
      }

      if (pathname === '/auth/sign-out' && req.method === 'POST') {
        const found = getSessionFromReq(req)
        if (found) sessions.delete(found.token)
        return sendJson(
          res,
          200,
          { success: true },
          { 'set-cookie': 'amplifygen3.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' }
        )
      }

      // ---------------------------------------------------------------------
      // POSTGREST COMPATIBLE RPC ROUTE (/rest/rpc/<fn>)
      // ---------------------------------------------------------------------
      if (pathname.startsWith('/rest/rpc/') && req.method === 'POST') {
        const fnName = pathname.slice('/rest/rpc/'.length)
        const meta = rpcMeta.get(fnName)
        if (!meta) {
          return sendJson(res, 404, {
            code: 'PGRST202',
            message: `Could not find function public.${fnName}`,
            details: null,
            hint: null,
          })
        }

        const body = await readJsonBody(req)
        const { role, userId } = getCallerRole(req)

        const namedArgs = []
        const values = []
        let idx = 1
        for (const [k, v] of Object.entries(body || {})) {
          const argPos = meta.argNames.indexOf(k)
          const pgType = argPos >= 0 ? meta.argTypes[argPos] : null
          const isJson = pgType === 'jsonb' || pgType === 'json'
          const cast = pgType ? `::${pgType}` : ''
          namedArgs.push(`${ident(k)} => $${idx++}${cast}`)
          values.push(v === null || v === undefined ? null : isJson ? JSON.stringify(v) : v)
        }

        const callSql = `select * from public.${ident(fnName)}(${namedArgs.join(', ')})`
        try {
          const result = await asRole(db, role, userId, (tx) => tx.query(callSql, values))
          const isSingle = (req.headers.accept || '').includes('application/vnd.pgrst.object+json')
          if (meta.returnsSet) {
            if (isSingle) {
              if (result.rows.length !== 1) {
                return sendJson(res, 406, { code: 'PGRST116', message: 'Expected single row' })
              }
              return sendJson(res, 200, result.rows[0])
            }
            return sendJson(res, 200, result.rows)
          }
          const firstRow = result.rows[0]
          const keys = firstRow ? Object.keys(firstRow) : []
          if (keys.length === 1 && keys[0] === fnName) {
            return sendJson(res, 200, firstRow[fnName])
          }
          return sendJson(res, 200, firstRow ?? null)
        } catch (err) {
          const mapped = mapPgError(err)
          return sendJson(res, mapped.status, mapped.body)
        }
      }

      // ---------------------------------------------------------------------
      // POSTGREST COMPATIBLE TABLE/VIEW ROUTES (/rest/<table>)
      // ---------------------------------------------------------------------
      if (pathname.startsWith('/rest/')) {
        const tableName = pathname.slice('/rest/'.length)
        const safeTable = ident(tableName)
        const { role, userId } = getCallerRole(req)
        const prefer = String(req.headers.prefer || '')
        const isSingle = (req.headers.accept || '').includes('application/vnd.pgrst.object+json')

        try {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const cols = buildSelectCols(url.searchParams.get('select'))
            const { whereSql, values } = buildWhereClause(url.searchParams, 1)
            const orderSql = buildOrderSql(url.searchParams.get('order'))
            const limitParam = url.searchParams.get('limit')
            const offsetParam = url.searchParams.get('offset')
            const limitSql = limitParam ? `limit ${Math.min(1000, Math.max(0, Number(limitParam)))}` : 'limit 1000'
            const offsetSql = offsetParam ? `offset ${Math.max(0, Number(offsetParam))}` : ''

            const result = await asRole(db, role, userId, (tx) =>
              tx.query(`select ${cols} from public.${safeTable} ${whereSql} ${orderSql} ${limitSql} ${offsetSql}`, values)
            )

            const headers = {}
            if (prefer.includes('count=exact')) {
              headers['content-range'] = `0-${Math.max(0, result.rows.length - 1)}/${result.rows.length}`
            }
            if (req.method === 'HEAD') {
              res.writeHead(200, headers)
              res.end()
              return
            }
            if (isSingle) {
              if (result.rows.length !== 1) {
                return sendJson(res, 406, {
                  code: 'PGRST116',
                  message: `JSON object requested, multiple (or no) rows returned (${result.rows.length})`,
                })
              }
              return sendJson(res, 200, result.rows[0], headers)
            }
            return sendJson(res, 200, result.rows, headers)
          }

          if (req.method === 'POST') {
            const body = await readJsonBody(req)
            const rows = Array.isArray(body) ? body : [body]
            if (rows.length === 0) return sendJson(res, 201, [])

            const cols = Object.keys(rows[0])
            const colSql = cols.map(ident).join(', ')
            const values = []
            let idx = 1
            const rowPlaceholders = rows.map((row) => {
              const ph = cols.map((c) => {
                const v = row[c]
                values.push(v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v)
                return `$${idx++}`
              })
              return `(${ph.join(', ')})`
            })

            const onConflict = url.searchParams.get('on_conflict')
            let conflictSql = ''
            if (onConflict && prefer.includes('resolution=merge-duplicates')) {
              const conflictCols = onConflict.split(',').map((c) => ident(c.trim())).join(', ')
              const updates = cols.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')
              conflictSql = `on conflict (${conflictCols}) do update set ${updates}`
            }

            const returningSql = prefer.includes('return=representation')
              ? `returning ${buildSelectCols(url.searchParams.get('select'))}`
              : ''

            const result = await asRole(db, role, userId, (tx) =>
              tx.query(
                `insert into public.${safeTable} (${colSql}) values ${rowPlaceholders.join(', ')} ${conflictSql} ${returningSql}`,
                values
              )
            )
            if (!prefer.includes('return=representation')) {
              res.writeHead(201)
              res.end()
              return
            }
            return sendJson(res, 201, isSingle ? result.rows[0] : result.rows)
          }

          if (req.method === 'PATCH') {
            const body = await readJsonBody(req)
            const cols = Object.keys(body || {})
            if (cols.length === 0) return sendJson(res, 200, [])
            const values = []
            let idx = 1
            const sets = cols.map((c) => {
              const v = body[c]
              values.push(v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v)
              return `${ident(c)} = $${idx++}`
            })
            const { whereSql, values: wVals } = buildWhereClause(url.searchParams, idx)
            values.push(...wVals)
            const returningSql = prefer.includes('return=representation')
              ? `returning ${buildSelectCols(url.searchParams.get('select'))}`
              : ''
            const result = await asRole(db, role, userId, (tx) =>
              tx.query(`update public.${safeTable} set ${sets.join(', ')} ${whereSql} ${returningSql}`, values)
            )
            if (!prefer.includes('return=representation')) {
              res.writeHead(204)
              res.end()
              return
            }
            return sendJson(res, 200, isSingle ? result.rows[0] : result.rows)
          }

          if (req.method === 'DELETE') {
            const { whereSql, values } = buildWhereClause(url.searchParams, 1)
            const returningSql = prefer.includes('return=representation')
              ? `returning ${buildSelectCols(url.searchParams.get('select'))}`
              : ''
            const result = await asRole(db, role, userId, (tx) =>
              tx.query(`delete from public.${safeTable} ${whereSql} ${returningSql}`, values)
            )
            if (!prefer.includes('return=representation')) {
              res.writeHead(204)
              res.end()
              return
            }
            return sendJson(res, 200, isSingle ? result.rows[0] : result.rows)
          }
        } catch (err) {
          const mapped = mapPgError(err)
          return sendJson(res, mapped.status, mapped.body)
        }
      }

      return sendJson(res, 404, { code: 'NOT_FOUND', message: `Route ${pathname} not found` })
    } catch (err) {
      return sendJson(res, 500, { code: 'INTERNAL_ERROR', message: err?.message || 'Server error' })
    }
  })

  await new Promise((resolve) => server.listen(port, host, resolve))
  const addr = server.address()
  const actualPort = typeof addr === 'object' && addr ? addr.port : port
  const endpoint = `http://${host}:${actualPort}`

  return {
    server,
    db,
    endpoint,
    port: actualPort,
    close: async () => {
      server.closeAllConnections?.()
      await new Promise((resolve) => server.close(resolve))
      await db.close()
    },
  }
}

// Run standalone if invoked directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const { endpoint } = await startPgliteServer({
    dataDir: process.env.PGLITE_DATA_DIR || undefined,
  })
  console.log(`[synthgrove:pglite] Amplify Gen 3-compatible PGlite (PG19 WASM; cloud target PG17) dev backend listening at ${endpoint}`)
  console.log(`[synthgrove:pglite] Publishable key: hpk_v1.local`)
}
