# Evidence 05: Round 3 live preview refresh and search-assertion correction

Captured 2026-12-10. App: `synthgrove`, `preview`, AWS Amplify Gen 3 Basic plan. No production deployment or public publishing was performed.

## Fresh incognito browser audit

Command (from the repository root):

```bash
PATH="$PWD/.tools/node/bin:$PATH" \
PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/playwright" \
node scripts/e2e-cloud-audit.mjs
```

Observed:

- Live Studio loaded from Aurora PostgreSQL in **7,749 ms** in this run (networkidle + first neighbor; not a controlled performance benchmark).
- Loop WAV: **1,095 KB**, peak **0.743**, left/right difference **0.556**.
- One-shot WAV: **830 KB**, peak **0.682**, left/right difference **0.503**.
- Patch Tree and Play Evolution rendered and ran.
- Better Auth sign-up persisted across reload; fork commit updated the `?patch=...` URL.
- Private studio was created; Gen 3 inspector reported cloud PG17 and **385.9 ms** for the sampled RPC display.
- Temporary fork and studio were deleted through the UI.
- Mobile 390px showed zero document/card overflow.
- Zero console errors, page errors, or HTTP >=400 responses.

Raw output: `runs/round3/cloud-audit.log` (git-ignored).

## False-positive search assertion found and fixed

The first Atlas screenshot from this audit showed **Ranked Results (0)** and **Querying Atlas…**. The old script nevertheless passed because `waitForSelector('text=Acid Resonant Lead')` can match an opacity-zero map label. This was a test defect, not evidence that the RPC had returned the patch.

A separate live probe waited for completion and observed:

```text
Ranked Results (1)
1 Acid Resonant Lead ... 66% sonic match fuzzy 50%
```

Screenshot: `runs/round3/atlas-wait.png`; article upload copy: `submissions/article-images/03-timbre-atlas.png`.

The local and cloud scripts now wait for the exact **Ranked Results (1)** state. The local audit also verifies the first result inside the named `Ranked search results` region. The cloud script has a CSS fallback so it can verify the currently deployed bundle before that semantic region is redeployed.

A second run in anonymous-only mode (`CLOUD_ANONYMOUS_ONLY=1`) passed Beats 1a, 1b (Loop + One-shot), 2, and the corrected Beat 3 against the live URL with no new account. Raw output: `runs/round3/cloud-anonymous-audit.log`. The semantic region still needs a preview redeploy, but the corrected search assertion itself is now verified live.

## Local verification after the change

```text
Test Files  3 passed (3)
Tests       10 passed (10)
ALL 7 GOLDEN-PATH E2E BEATS (11 CHECKS) PASSED WITH ZERO ERRORS!
Production build: 469.45 kB entry JS (145.28 kB gzip),
                  ~196 kB total JS across 14 chunks, 9.36 kB CSS gzip.
```

The added check focuses the C4 piano key, holds Enter, verifies the held state, releases Enter, and verifies release.

## Pending maintenance

The AWS CLI session expired when deleting the throwaway audit user:

```text
aws: [ERROR]: Your session has expired. Please reauthenticate using 'aws login'.
```

Its temporary fork and studio were already removed. The sign-in user remains and must be deleted after reauthentication. This is recorded in `LIMITS.md` and the owner checklist; it is not reported as completed.
