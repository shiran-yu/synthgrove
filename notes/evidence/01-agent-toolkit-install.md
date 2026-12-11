# Evidence 01: AWS Agent Toolkit — `aws-amplify` Skill Installation

- **Captured (UTC):** 2026-12-08T20:49:30Z
- **Requirement satisfied:** Hard Requirement #1 ("Proof that the Amplify skill was installed in the AWS Agent Toolkit, and used to build your app.")
- **AWS CLI version:** `aws-cli/2.43.5 Python/3.14.10 Linux/6.18.33.2-microsoft-standard-WSL2 exe/x86_64.ubuntu.26`
- **Local tool installation path (no-sudo, project-local):** `.tools/aws-cli` / `.tools/bin/aws`

## 1. Exact Install Command & Output

To keep the host machine clean and strictly scoped inside the project workspace, we isolated `HOME` to `.tools/agent-home` and ran the official AWS Agent Toolkit command:

```bash
HOME="$PWD/.tools/agent-home" .tools/bin/aws agent-toolkit add-skill \
  --skill-name aws-amplify \
  --agent claude-code \
  --region us-east-1
```

**Observed output:**
```text
  Installed aws-amplify (v3) to Claude Code — ~/.claude/skills.
```

## 2. Verification (`list-installed-skills` & SHA-256)

```bash
HOME="$PWD/.tools/agent-home" .tools/bin/aws agent-toolkit list-installed-skills --region us-east-1
```

**Observed output (workspace root sanitized as `<repo-root>`):**
```json
{
    "skills": [
        {
            "agent": "Claude Code",
            "name": "aws-amplify",
            "path": "<repo-root>/.tools/agent-home/.claude/skills/aws-amplify/SKILL.md"
        }
    ]
}
```

**Skill metadata (`.aws-skill-metadata`):**
```json
{"version": "v3"}
```

**`SKILL.md` SHA-256:**
```text
14ff3d0279a0b3cd783ef6f13881cd97fbfe05a9ff7fe2bf0679a6974cfff551  SKILL.md
```

## 3. Skill Reference Files Consulted Before Architecture & Coding

The installed `aws-amplify` v3 skill was read directly by the coding agent to govern architecture, schema design, security, and deployment choices:

- `SKILL.md` — Gen 3 vs Gen 2 decision rules, Critical Rules, Backend Rules, Security Considerations
- `references/getting-started.md` — Framework adapters, Node 22.12+ requirement, `.amplify/` artifact rules
- `references/backend-overview.md` — Managed PostgreSQL 17, Better Auth, PostgREST Data API map
- `references/backend-available.md` — Supported vs unavailable features (no S3/storage CLI, no WebSockets/cron, allowlisted extensions)
- `references/backend-postgres-best-practices.md` — Allowlisted extensions (`vector`, `pg_trgm`, `ltree`, `btree_gist`, `unaccent`, `pgcrypto`, etc.), `(select auth.uid())` RLS optimization, `text default auth.uid()` owner columns, `order by ... collate "C"` parity, keyset pagination, query timeouts (3s anon / 8s authenticated)
- `references/backend-auth-grants-rls.md` — Explicit table grants (`anon` / `authenticated`), per-operation RLS policies, `security_invoker = true` views, `SECURITY DEFINER` helpers in a `private` schema with `set search_path = ''`, `db lint --schema public,private --level performance`
- `references/backend-auth-policies.md` — Owner-only, public-read/owner-write, team-membership subquery & `private` schema helper patterns, Data API policy testing protocol
- `references/backend-auth-config.md` — `amplify.jsonc` `backend.auth` rules (`emailAndPassword.enabled`, `trustedOrigins` restrictions, `${env:NAME}` secrets)
- `references/backend-sdk-client.md` — `@aws-amplifygen3/backend-client-js` (`createClient`, `createClientFromEnv`, PostgREST error codes `42501`/`WRITE_CONFLICT`/`DB_UNAVAILABLE`)
- `references/backend-page-with-login.md` — End-to-end Vite/Next.js env var inlining (`AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`), cookie vs token mode, `scripts/check-login.mjs` verification recipe
- `references/backend-environments.md` — Branch lifecycle (active branches stay running; unused free-plan backends pause after 7 days)
- `references/backend-local-setup.md` — Local stack prerequisites (Docker/Finch), cloud preview alternative
- `references/what-not-to-do.md` — Guardrails (no hardcoded plan prices in app files, no manual CFN/CDK, no leaked secrets, no Cost Explorer estimates)

The skill was also mirrored into `.claude/skills/aws-amplify/` (git-ignored) for local Claude Code project discovery.
