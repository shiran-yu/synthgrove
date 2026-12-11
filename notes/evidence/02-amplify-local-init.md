# Evidence 02: Amplify Gen 3 Fullstack Scaffolding (`aws amplifygen3 local init`)

- **Captured (UTC):** 2026-12-08T20:54:50Z
- **CLI Version:** `aws-cli/2.43.5`
- **Command:**
```bash
AWS_AMPLIFY_TELEMETRY=0 aws amplifygen3 local init --type fullstack --app synthgrove --skip-install --output json
```
- **Observed Output (workspace root sanitized as `<repo-root>`):**
```json
{
  "ok": true,
  "data": {
    "app": "synthgrove",
    "type": "fullstack",
    "config": "amplify.jsonc (created)",
    "path": "<repo-root>"
  },
  "next_steps": [
    "Add SQL files to migrations/",
    "aws amplifygen3 local run",
    "aws amplifygen3 deploy"
  ]
}
```
- **Ordered SQL Migrations Created in `migrations/` (`YYYYMMDDHHMMSS_name.sql`):**
  - `migrations/20261208205930_init_extensions_and_core_tables.sql`
  - `migrations/20261208205932_create_rpc_functions_and_views.sql`
  - `migrations/20261208205934_seed_flagship_sound_trees.sql`
- **Skill-Guided Refinements Applied to `amplify.jsonc` & `.amplifyignore`:**
  - Added `"spa_fallback": "/index.html"` per `aws-amplify/references/core-routes.md`.
  - Configured `backend.auth` with `"appName": "SynthGrove"`, `"emailAndPassword": { "enabled": true, "minPasswordLength": 8 }` cleanly across root, `env.preview`, and `env.production` (no localhost origins in cloud `trustedOrigins`) per `aws-amplify/references/backend-auth-config.md`.
  - Added `.amplifyignore` excluding `.tools/`, `.claude/`, `.secrets/`, `node_modules/`, `dist/`, `runs/`, `notes/`, `judging/`, `submissions/`, `tests/`, `scripts/` so cloud deploys upload only the minimal app + `migrations/*.sql`.
  - Verified `.secrets/` and `amplify.local.json` are git-ignored per `aws-amplify/references/backend-start.md`.
