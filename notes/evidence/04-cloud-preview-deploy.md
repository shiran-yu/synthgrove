# Evidence 04: Live AWS Amplify Gen 3 `preview` Deployment & Aurora PG17 Verification

- **Captured (UTC):** 2026-12-09T21:06:29Z
- **App / Environment:** `synthgrove` / `preview` (`us-east-1`, AWS Amplify Gen 3 Basic Plan — `$0.00` spent)
- **Live Preview URL (`Visit:`):** `https://preview-dpso--synthgrove.amplify.app`
- **Console Monitor (`Monitor:`):** `https://us-east-1.console.aws.amazon.com/amplifygen3/apps/synthgrove/deployments/preview/4hc69pp6gu`
- **Deployments Verified:**
  1. `ddnm1dwqfo` — initial `preview` deploy (3 migrations applied on fresh Aurora PG17 in `31s`, Vite build `5.8s`, deployed `1.5s`, total `41s`)
  2. `pwzf8yrbpy` — redeploy after tightening deployer IAM policy to zero IAM write actions (`16s` total, `0 applied, 3 skipped`, build `4.1s`)
  3. `4hc69pp6gu` — redeploy with delete-fallback URL sync + built-in `psql` security lint (`29s` total, `3.2s` build, **0 security lint warnings**)

## 1. Verbatim `aws amplifygen3 deploy` Output (`4hc69pp6gu`)

```text
Deploying to App "synthgrove"
→ Uploading files
✓ Files uploaded in 1.0s

DeploymentID 4hc69pp6gu created in Environment preview!
  Visit:    https://preview-dpso--synthgrove.amplify.app
  Monitor:  https://us-east-1.console.aws.amazon.com/amplifygen3/apps/synthgrove/deployments/preview/4hc69pp6gu
  → Queued...
  → In progress...
  ✓ Migrations applied in 22s (0 applied, 3 skipped)
  ✓ Built in 3.2s
  ✓ Deployed in 1.2s
  ✓ Deployment succeeded! (29s)
✓ Backend READY on the managed source branch: no new migrations, 3 already applied; /health answers 200
✓ https://preview-dpso--synthgrove.amplify.app answers 200 after 1s
```

## 2. Live Aurora PostgreSQL 17.9 Version, Extensions, Storage & Usage Telemetry

Verified directly via `aws amplifygen3 db query --env preview --psql <psql-18>` and `aws amplifygen3 app get --app synthgrove --region us-east-1 --output json`:

```text
version
------------------------------------------------------------------------------------------------------------
PostgreSQL 17.9 on aarch64-unknown-linux-gnu, compiled by aarch64-unknown-linux-gnu-gcc (GCC) 10.5.0, 64-bit
(1 row)

extname  extversion
-------  ----------
ltree    1.3
pg_trgm  1.6
vector   0.8.1
(3 rows)

patches_total_size  rows
------------------  ----
296 kB              15
(1 row)
```

**Amplify Gen 3 `app get` Metrics (`2026-12-09T21:08Z`):**
- `Backend.Status`: `READY`
- `AppliedBackendConfig.Database`: `MaxBackendCapacityUnits: 1`, `BackupRetentionDays: 1`
- `DatabaseUsage.MonthlyBackendCapacityUnitHours`: **`0.2011`** (`0.20%` of Basic Plan's 100 BCU-hr monthly allowance)
- `Security.Firewall`: **`Secured by default`** (AWS WAF + Shield Standard)

## 3. Official Amplify Gen 3 Security & Performance Lint (`db lint`)

```bash
aws amplifygen3 db lint --env preview --schema public,private --level performance --psql <psql-18>
```

**Verbatim output:**
```text
Warning: plpgsql_check extension not installed; skipping plpgsql function checks (catalog and security checks still run)
(0 rows)
```

**Result:** **0 security findings, 0 RLS policy warnings, 0 redundant/missing index warnings** across both `public` and `private` schemas on live Aurora PostgreSQL 17.9.

## 4. Official `scripts/check-login.mjs` Against Live Cloud Aurora PG17

```text
{
  seededPublic: 15,
  own: 1,
  other: 0,
  anonSeen: 0,
  similarCount: 4,
  treeNodes: 5,
  studioBeforeJoin: 0,
  studioAfterJoin: 1,
  leakBlocked: true
} OK
```
*(Both throwaway `check-a-*` / `check-b-*` users deleted immediately afterward via `aws amplifygen3 backend user delete --env preview`.)*

## 5. Incognito Chromium Live-URL E2E Audit (`scripts/e2e-cloud-audit.mjs`)

Opened `https://preview-dpso--synthgrove.amplify.app` in a fresh incognito Chromium context (`1440×900` desktop + `390×844` mobile) with zero cache or cookies:

- **Beat 1a:** Live cloud Studio loaded all 15 patches from Aurora PG17 with zero offline fallback banner and wide centered `pgvector` neighbors (`89.6%` *Neon Sub Pluck* → `63.6%` *Prism Shimmer Arp*).
- **Beat 1b:** Exported both **Loop** (`1095 KB`, `peak=0.743`, `stereoDiff=0.556`) and **1-Shot** (`830 KB`, `peak=0.682`, `stereoDiff=0.503`) full-FX 16-bit stereo WAV files.
- **Beat 2:** `Patch Tree` rendered all 5 nodes of `Analog Horizon` + ran live **Play Evolution (`G0 → G2`)**.
- **Beat 3:** `Timbre Atlas` typo search (`"rezonant"`) resolved *Acid Resonant Lead* at #1 via Hybrid RRF on live Aurora PG17.
- **Beat 4a & 4b:** Live Managed Better Auth sign-up persisted across full page reload; committing `Cloud Smoke Fork` updated URL to `?patch=cloud-smoke-fork-*` and wrote a live `ltree` child generation into Aurora PG17.
- **Beat 5 & 6:** Created Private RLS Studio with `GROVE-` code; opened `Gen 3` Architecture Inspector confirming `AWS Amplify Gen 3 Cloud (PG17)`, measured WAN RPC round-trip **`215.9 ms`**, on-device 32-D vector **`6.3 ms`**, and Escape close; then cleanly deleted both temporary Studio and temporary Fork (`Delete Studio` & `Delete Mine`) and deleted the throwaway test user.
- **Beat 7 (390×844 mobile incognito):** Zero horizontal overflow and zero internal sequencer card overflow; zero console errors, zero page errors, zero HTTP `>= 400` responses.

Live cloud screenshots archived locally in `runs/screenshots/cloud/` (git-ignored).
