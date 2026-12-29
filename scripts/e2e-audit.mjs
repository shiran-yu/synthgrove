import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { startPgliteServer } from './dev-pglite-server.mjs'

const execFileAsync = promisify(execFile)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const SHOT_DIR = path.join(ROOT, 'runs', 'screenshots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url)
      if (r.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

const pglite = await startPgliteServer({ port: 3001, host: '127.0.0.1' })
let previewProc = null
let browser = null

const consoleErrors = []
const pageErrors = []

try {
  // 1. Build production bundle with Amplify backend env vars inlined
  console.log('[audit] Building production bundle wired to local PGlite backend...')
  await execFileAsync('npm', ['run', 'build'], {
    cwd: ROOT,
    env: {
      ...process.env,
      AMPLIFY_BACKEND_URL: pglite.endpoint,
      AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local',
    },
  })

  // Confirm built JS chunks contain inlined AMPLIFY_BACKEND_URL (aws-amplify skill step 7 check)
  const assetDir = path.join(ROOT, 'dist', 'assets')
  const jsFiles = fs.readdirSync(assetDir).filter((f) => f.endsWith('.js'))
  const hasUrlInlined = jsFiles.some((f) =>
    fs.readFileSync(path.join(assetDir, f), 'utf8').includes(pglite.endpoint)
  )
  if (!hasUrlInlined) {
    throw new Error('AMPLIFY_BACKEND_URL was NOT inlined into dist/assets/*.js!')
  }
  console.log('[audit] Verified AMPLIFY_BACKEND_URL inlined into production dist bundle.')

  // 2. Serve production build via vite preview
  previewProc = spawn(
    'npx',
    ['vite', 'preview', '--port', '5173', '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: ROOT,
      stdio: 'pipe',
    }
  )
  const appUrl = 'http://127.0.0.1:5173'
  await waitForHttp(appUrl)
  console.log(`[audit] Preview server ready at ${appUrl}`)

  // 3. Launch Chromium
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text()
      if (txt.includes('ERR_INTERNET_DISCONNECTED')) return
      console.error('[browser console.error]', txt)
      consoleErrors.push(txt)
    }
  })
  page.on('pageerror', (err) => {
    console.error('[browser pageerror]', err.message)
    pageErrors.push(err.message)
  })
  page.on('response', async (resp) => {
    if (resp.url().includes('3001') && resp.status() >= 400) {
      console.error('[backend error]', resp.status(), resp.url(), await resp.text().catch(() => ''))
    }
  })

  // --- BEAT 1: Studio Desktop Landing (Zero-Auth Instant Playground) ---
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await page.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 10000 })
  await page.waitForSelector('text=pgvector · Sonic Neighbors', { timeout: 10000 })
  await page.waitForTimeout(600)

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  if (desktopOverflow) throw new Error('Horizontal overflow detected on desktop 1440px!')

  // Select Morph B from Sonic Neighbors to show dual radar + live morph deck
  const firstMorphBtn = page.locator('aside button:has-text("Morph B")').first()
  await firstMorphBtn.click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '01-studio-desktop.png'), fullPage: false })
  console.log('[audit] Beat 1a passed: Studio loaded, pgvector neighbors populated, Morph B active.')

  // --- BEAT 1c: Accessible piano keyboard Enter/Space playback ---
  const c4Key = page.getByRole('button', { name: /Play C4 \(key A\)/ })
  await c4Key.focus()
  await page.keyboard.down('Enter')
  await page.waitForTimeout(80)
  const heldClass = await c4Key.getAttribute('class')
  if (!heldClass?.includes('bg-[#f0a84b]')) {
    throw new Error('Focused piano key did not enter its held/playing state on Enter.')
  }
  await page.keyboard.up('Enter')
  await page.waitForTimeout(80)
  const releasedClass = await c4Key.getAttribute('class')
  if (releasedClass?.includes('bg-[#f0a84b]')) {
    throw new Error('Focused piano key remained held after Enter release.')
  }
  console.log('[audit] Beat 1c passed: focused piano key plays on Enter and releases on keyup.')

  // --- BEAT 1d: Live Oscilloscope on Chord + Zero-Login Tweak-Preserving Share URL ---
  await page.getByRole('button', { name: 'Chord' }).click()
  await page.waitForSelector('text=Live Scope · Audio Out', { timeout: 3000 })
  await page.getByRole('button', { name: 'Share URL' }).click()
  await page.waitForTimeout(200)
  const sharedUrl = page.url()
  if (!sharedUrl.includes('tweaks=')) {
    throw new Error(`Share URL did not encode unsaved Morph/tweak state: ${sharedUrl}`)
  }
  const verifyPage = await context.newPage()
  await verifyPage.goto(sharedUrl, { waitUntil: 'networkidle' })
  await verifyPage.waitForSelector('text=UNSAVED TWEAKS', { timeout: 10000 })
  await verifyPage.close()
  console.log('[audit] Beat 1d passed: Chord activates Live Scope and Share URL preserves unsaved tweaks across fresh tab.')

  // --- BEAT 1b: True Stereo WAV Export (Loop & 1-Shot) in Chromium OfflineAudioContext ---
  await page.locator('aside button:has-text("Midnight Horizon Pad")').first().click()
  await page.waitForSelector('h1:has-text("Midnight Horizon Pad")', { timeout: 6000 })
  const checkWavDownload = async (label) => {
    const [wavDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.getByRole('button', { name: 'Export WAV' }).click(),
    ])
    const wavPath = await wavDownload.path()
    if (!wavPath) throw new Error(`${label} WAV download had no path!`)
    const wavBuf = fs.readFileSync(wavPath)
    const riff = wavBuf.subarray(0, 4).toString('ascii')
    const channels = wavBuf.readUInt16LE(22)
    const sampleRate = wavBuf.readUInt32LE(24)
    let maxPeak = 0
    let maxDiffLR = 0
    for (let off = 44; off + 3 < wavBuf.length; off += 4) {
      const l = wavBuf.readInt16LE(off) / 32768
      const r = wavBuf.readInt16LE(off + 2) / 32768
      maxPeak = Math.max(maxPeak, Math.abs(l), Math.abs(r))
      maxDiffLR = Math.max(maxDiffLR, Math.abs(l - r))
    }
    if (riff !== 'RIFF' || channels !== 2 || maxPeak < 0.05 || maxDiffLR < 0.005) {
      throw new Error(
        `${label} stereo WAV export check failed: riff=${riff} ch=${channels} sr=${sampleRate} peak=${maxPeak.toFixed(4)} diffLR=${maxDiffLR.toFixed(4)}`
      )
    }
    console.log(
      `[audit] Beat 1b (${label}) passed: Real Chromium stereo WAV (${Math.round(wavBuf.length / 1024)} KB, ${sampleRate} Hz, peak=${maxPeak.toFixed(3)}, stereoDiff=${maxDiffLR.toFixed(3)}).`
    )
  }
  await checkWavDownload('Loop')
  await page.getByRole('button', { name: /WAV export mode/ }).click()
  await checkWavDownload('1-Shot')
  await page.getByRole('button', { name: /WAV export mode/ }).click()

  // Return to Analog Horizon before Patch Tree beat
  await page.locator('aside button:has-text("Analog Horizon")').first().click()
  await page.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 6000 })

  // --- BEAT 2: Patch Tree (PostgreSQL ltree Genealogy + Play Evolution) ---
  await page.getByRole('button', { name: 'Patch Tree' }).click()
  await page.waitForSelector('text=Acid Resonant Lead', { timeout: 8000 })
  await page.waitForTimeout(300)
  const playEvoBtn = page.getByRole('button', { name: /Play Evolution/ })
  await playEvoBtn.click()
  await page.waitForSelector('button:has-text("Stop Evolution")', { timeout: 5000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(SHOT_DIR, '02-genealogy-tree.png'), fullPage: false })
  await page.getByRole('button', { name: 'Stop Evolution' }).click()
  console.log('[audit] Beat 2 passed: ltree Genealogy Tree + Play Evolution sweep verified.')

  // --- BEAT 3: Timbre Atlas (2D pgvector Map + pg_trgm Fuzzy Hybrid Search) ---
  await page.getByRole('button', { name: 'Timbre Atlas' }).click()
  await page.waitForSelector('text=2D Perceptual Timbre Map', { timeout: 8000 })
  const searchInput = page.locator('#atlas-search')
  await searchInput.fill('rezonant')
  await page.getByRole('button', { name: 'Search Atlas' }).click()
  await page.getByText('Ranked Results (1)', { exact: true }).waitFor({ state: 'visible', timeout: 10000 })
  const rankedPanel = page.getByRole('region', { name: 'Ranked search results' })
  const foundAcid = await rankedPanel.getByRole('button', { name: /Acid Resonant Lead/ }).first().isVisible()
  if (!foundAcid) {
    throw new Error('Hybrid RRF fuzzy search for "rezonant" did not rank Acid Resonant Lead first!')
  }
  await page.screenshot({ path: path.join(SHOT_DIR, '03-timbre-atlas.png'), fullPage: false })
  console.log(
    '[audit] Beat 3 passed: Timbre Atlas + pg_trgm typo search ("rezonant" -> Acid Resonant Lead).'
  )

  // --- BEAT 4: Better Auth Sign-Up + Reload Persistence + Fork into ltree + Share URL ---
  await page.getByRole('button', { name: 'Sign In / Join' }).click()
  await page.getByRole('button', { name: 'Quick Fill' }).click()
  await page.getByRole('button', { name: 'Create Account & Unlock Forking' }).click()
  await page.waitForSelector('button[title="Sign out"]', { timeout: 8000 })

  // Reload to verify session persists cleanly (aws-amplify skill step 6 requirement)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('button[title="Sign out"]', { timeout: 8000 })
  console.log('[audit] Beat 4a passed: Better Auth sign-up & reload persistence verified.')

  // Fork active patch into PostgreSQL ltree
  await page.getByRole('button', { name: 'Studio' }).first().click()
  await page.getByRole('button', { name: 'Fork into Tree' }).click()
  await page.locator('input[placeholder*="Velvet Sub"]').fill('E2E Shimmer Fork')
  await page.getByRole('button', { name: 'Commit Fork to PostgreSQL' }).click()
  await page.waitForSelector('h1:has-text("E2E Shimmer Fork")', { timeout: 8000 })
  const forkedUrl = page.url()
  if (!forkedUrl.includes('patch=e2e-shimmer-fork')) {
    throw new Error(`Share URL did not update after fork commit: ${forkedUrl}`)
  }
  console.log(`[audit] Beat 4b passed: Live ltree fork committed & URL updated (${forkedUrl}).`)

  // --- BEAT 5: Collaborative Private Studio (RLS) ---
  await page.getByRole('button', { name: 'Studios' }).first().click()
  await page.locator('input[placeholder*="Starfall"]').fill('Maya Indie OST Lab')
  await page.getByRole('button', { name: /Create Studio/ }).click()
  await page.waitForSelector('text=GROVE-', { timeout: 8000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '04-private-studio.png'), fullPage: false })
  console.log('[audit] Beat 5 passed: Private RLS Studio created with GROVE- invite code.')

  // --- BEAT 6: AWS Amplify Gen 3 Architecture Inspector Drawer + Escape Close ---
  await page.getByRole('button', { name: /Inspect AWS Amplify Gen 3/ }).click()
  await page.waitForSelector('text=Self-Contained Amplify Gen 3 Footprint', { timeout: 6000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '05-gen3-inspector.png'), fullPage: false })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const drawerStillOpen = await page
    .locator('text=Self-Contained Amplify Gen 3 Footprint')
    .isVisible()
  if (drawerStillOpen) throw new Error('Gen 3 Inspector drawer did not close on Escape key!')
  console.log('[audit] Beat 6 passed: Gen 3 Inspector drawer verified & closed via Escape.')

  // --- BEAT 7: Mobile 390px Responsive & Internal Card Overflow Audit ---
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const mPage = await mobileCtx.newPage()
  mPage.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('ERR_INTERNET_DISCONNECTED')) {
      consoleErrors.push(`[mobile] ${msg.text()}`)
    }
  })
  mPage.on('pageerror', (err) => pageErrors.push(`[mobile] ${err.message}`))
  await mPage.goto(appUrl, { waitUntil: 'networkidle' })
  await mPage.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 10000 })
  await mPage.waitForTimeout(400)

  const mobileAudit = await mPage.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
    const sections = Array.from(document.querySelectorAll('section'))
    const cardOverflows = sections
      .filter((s) => s.scrollWidth > s.clientWidth + 2)
      .map((s) => ({
        text: (s.textContent || '').slice(0, 40),
        scrollW: s.scrollWidth,
        clientW: s.clientWidth,
      }))
    return { docOverflow, cardOverflows }
  })
  await mPage.screenshot({ path: path.join(SHOT_DIR, '06-studio-mobile.png'), fullPage: false })
  // Scroll down to 16-step sequencer & keyboard to capture mobile proof
  await mPage.locator('text=04 · 16-Step Sequencer').scrollIntoViewIfNeeded()
  await mPage.waitForTimeout(200)
  await mPage.screenshot({
    path: path.join(SHOT_DIR, '07-studio-mobile-sequencer.png'),
    fullPage: false,
  })
  await mobileCtx.close()
  if (mobileAudit.docOverflow || mobileAudit.cardOverflows.length > 0) {
    throw new Error(
      `Mobile 390px overflow detected: ${JSON.stringify(mobileAudit)}`
    )
  }
  console.log('[audit] Beat 7 passed: Mobile 390px layout & sequencer cards have zero overflow.')

  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    throw new Error(
      `Browser errors detected! consoleErrors=${JSON.stringify(consoleErrors)} pageErrors=${JSON.stringify(pageErrors)}`
    )
  }

  console.log('\n[audit] ALL 7 GOLDEN-PATH E2E BEATS (12 CHECKS) PASSED WITH ZERO ERRORS!')
  console.log(`[audit] Screenshots saved to ${SHOT_DIR}`)
} finally {
  await browser?.close()
  previewProc?.kill('SIGKILL')
  await pglite.close()
}
process.exit(0)
