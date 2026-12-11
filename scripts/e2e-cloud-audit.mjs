import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const SHOT_DIR = path.join(ROOT, 'runs', 'screenshots', 'cloud')
fs.mkdirSync(SHOT_DIR, { recursive: true })

const APP_URL = process.env.CLOUD_APP_URL || 'https://preview-dpso--synthgrove.amplify.app'
const consoleErrors = []
const pageErrors = []
const failedRequests = []
let createdUserEmail = null
let rpcLatencyText = 'not sampled (anonymous-only)'

let browser = null

try {
  console.log(`[cloud-audit] Opening incognito Chromium against ${APP_URL} ...`)
  browser = await chromium.launch({ headless: true })
  // Fresh incognito context (empty storage/cookies/cache)
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text()
      console.error('[cloud console.error]', txt)
      consoleErrors.push(txt)
    }
  })
  page.on('pageerror', (err) => {
    console.error('[cloud pageerror]', err.message)
    pageErrors.push(err.message)
  })
  page.on('response', async (resp) => {
    if (resp.status() >= 400 && !resp.url().includes('favicon.ico')) {
      const body = await resp.text().catch(() => '')
      failedRequests.push({ status: resp.status(), url: resp.url(), body: body.slice(0, 200) })
      console.error('[cloud HTTP >=400]', resp.status(), resp.url(), body.slice(0, 160))
    }
  })

  // --- BEAT 1a: Live Cloud Studio Landing & Latency ---
  const t0 = Date.now()
  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 15000 })
  await page.waitForSelector('text=pgvector · Sonic Neighbors', { timeout: 15000 })
  await page.waitForSelector('aside >> text=Neon Sub Pluck', { timeout: 15000 })
  const loadMs = Date.now() - t0
  await page.waitForTimeout(400)

  const offlineBannerVisible = await page.locator('text=Offline In-Memory Preview').isVisible()
  if (offlineBannerVisible) {
    throw new Error('Offline In-Memory Preview banner appeared on live cloud deployment!')
  }
  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  if (desktopOverflow) throw new Error('Horizontal overflow detected on desktop 1440px!')

  const firstMorphBtn = page.locator('aside button:has-text("Morph B")').first()
  await firstMorphBtn.click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '01-studio-desktop.png'), fullPage: false })
  console.log(`[cloud-audit] Beat 1a passed: Live cloud Studio loaded in ${loadMs} ms from Aurora PG17.`)

  // --- BEAT 1b: Real Chromium Stereo WAV Export (Loop + 1-Shot) ---
  await page.locator('aside button:has-text("Midnight Horizon Pad")').first().click()
  await page.waitForSelector('h1:has-text("Midnight Horizon Pad")', { timeout: 8000 })
  const verifyWav = async (label) => {
    const [wavDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      page.getByRole('button', { name: 'Export WAV' }).click(),
    ])
    const wavPath = await wavDownload.path()
    const wavBuf = fs.readFileSync(wavPath)
    const riff = wavBuf.subarray(0, 4).toString('ascii')
    const channels = wavBuf.readUInt16LE(22)
    let maxPeak = 0
    let maxDiffLR = 0
    for (let off = 44; off + 3 < wavBuf.length; off += 4) {
      const l = wavBuf.readInt16LE(off) / 32768
      const r = wavBuf.readInt16LE(off + 2) / 32768
      maxPeak = Math.max(maxPeak, Math.abs(l), Math.abs(r))
      maxDiffLR = Math.max(maxDiffLR, Math.abs(l - r))
    }
    if (riff !== 'RIFF' || channels !== 2 || maxPeak < 0.05 || maxDiffLR < 0.005) {
      throw new Error(`Cloud ${label} WAV check failed: peak=${maxPeak}, diffLR=${maxDiffLR}`)
    }
    console.log(
      `[cloud-audit] Beat 1b (${label}) passed: ${Math.round(wavBuf.length / 1024)} KB stereo WAV (peak=${maxPeak.toFixed(3)}, stereoDiff=${maxDiffLR.toFixed(3)}).`
    )
  }
  await verifyWav('Loop')
  await page.getByRole('button', { name: /WAV export mode/ }).click()
  await verifyWav('1-Shot')
  await page.getByRole('button', { name: /WAV export mode/ }).click()

  // Return to Analog Horizon
  await page.locator('aside button:has-text("Analog Horizon")').first().click()
  await page.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 8000 })

  // --- BEAT 2: Patch Tree + Play Evolution ---
  await page.getByRole('button', { name: 'Patch Tree' }).click()
  await page.waitForSelector('text=Acid Resonant Lead', { timeout: 10000 })
  await page.getByRole('button', { name: /Play Evolution/ }).click()
  await page.waitForSelector('button:has-text("Stop Evolution")', { timeout: 6000 })
  await page.waitForTimeout(450)
  await page.screenshot({ path: path.join(SHOT_DIR, '02-genealogy-tree.png'), fullPage: false })
  await page.getByRole('button', { name: 'Stop Evolution' }).click()
  console.log('[cloud-audit] Beat 2 passed: Live ltree Patch Tree + Play Evolution verified.')

  // --- BEAT 3: Timbre Atlas Hybrid RRF Typo Search on Aurora PG17 ---
  await page.getByRole('button', { name: 'Timbre Atlas' }).click()
  await page.waitForSelector('text=2D Perceptual Timbre Map', { timeout: 10000 })
  await page.locator('#atlas-search').fill('rezonant')
  await page.getByRole('button', { name: 'Search Atlas' }).click()
  // Wait for the RPC-backed result panel, not a patch label that is merely present
  // (opacity-zero map labels are still "visible" to Playwright's visibility check).
  await page.getByText('Ranked Results (1)', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
  const semanticPanel = page.getByRole('region', { name: 'Ranked search results' })
  const rankedPanel = (await semanticPanel.count())
    ? semanticPanel
    : page.locator('div.max-h-\\[450px\\]').first()
  const topAtlasResult = rankedPanel.getByRole('button', { name: /Acid Resonant Lead/ }).first()
  await topAtlasResult.waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOT_DIR, '03-timbre-atlas.png'), fullPage: false })
  console.log('[cloud-audit] Beat 3 passed: Live Aurora PG17 Hybrid RRF typo search returned exactly 1 ranked result with Acid Resonant Lead first.')

  // Anonymous-only mode verifies the live read path without leaving another test account.
  if (process.env.CLOUD_ANONYMOUS_ONLY === '1') {
    console.log(JSON.stringify({ status: 'PASS', mode: 'anonymous-only', appUrl: APP_URL, rankedResult: 'Acid Resonant Lead' }, null, 2))
  } else {
  // --- BEAT 4: Live Managed Better Auth Sign-Up + Reload Persistence + Live Fork + Cleanup ---
  await page.getByRole('button', { name: 'Sign In / Join' }).click()
  await page.getByRole('button', { name: 'Quick Fill' }).click()
  createdUserEmail = await page.locator('input[type="email"]').inputValue()
  console.log(`[cloud-audit] Created incognito test user: ${createdUserEmail}`)
  await page.getByRole('button', { name: 'Create Account & Unlock Forking' }).click()
  await page.waitForSelector('button[title="Sign out"]', { timeout: 15000 })

  await page.reload({ waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('button[title="Sign out"]', { timeout: 15000 })
  console.log('[cloud-audit] Beat 4a passed: Live Better Auth session persisted across full reload.')

  await page.getByRole('button', { name: 'Studio' }).first().click()
  await page.getByRole('button', { name: 'Fork into Tree' }).click()
  await page.locator('input[placeholder*="Velvet Sub"]').fill('Cloud Smoke Fork')
  await page.getByRole('button', { name: 'Commit Fork to PostgreSQL' }).click()
  await page.waitForSelector('h1:has-text("Cloud Smoke Fork")', { timeout: 15000 })
  const forkedUrl = page.url()
  if (!forkedUrl.includes('patch=cloud-smoke-fork')) {
    throw new Error(`Cloud share URL did not update after fork: ${forkedUrl}`)
  }
  console.log(`[cloud-audit] Beat 4b passed: Live Aurora PG17 fork committed (${forkedUrl}).`)

  // --- BEAT 5: Live Private RLS Studio Create + Screenshot + Cleanup ---
  await page.getByRole('button', { name: 'Studios' }).first().click()
  await page.locator('input[placeholder*="Starfall"]').fill('Cloud Verify Studio')
  await page.getByRole('button', { name: /Create Studio/ }).click()
  await page.waitForSelector('text=GROVE-', { timeout: 15000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '04-private-studio.png'), fullPage: false })

  // --- BEAT 6: Gen 3 Architecture Inspector showing AWS Amplify Gen 3 Cloud (PG17) ---
  await page.getByRole('button', { name: /Inspect AWS Amplify Gen 3/ }).click()
  await page.waitForSelector('text=AWS Amplify Gen 3 Cloud (PG17)', { timeout: 8000 })
  rpcLatencyText = await page.locator('text=/\\d+(\\.\\d+)? ms/').first().textContent()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOT_DIR, '05-gen3-inspector.png'), fullPage: false })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  console.log(`[cloud-audit] Beat 6 passed: Live Cloud PG17 Inspector verified (measured RPC: ${rpcLatencyText}).`)

  // Clean up test studio & test fork so preview catalog remains clean!
  await page.getByRole('button', { name: 'Delete Studio' }).click()
  await page.getByRole('button', { name: 'Confirm Delete Studio?' }).click()
  await page.waitForSelector('text=No studios yet', { timeout: 10000 })
  await page.getByRole('button', { name: 'Studio' }).first().click()
  await page.waitForSelector('h1:has-text("Cloud Smoke Fork")', { timeout: 8000 })
  await page.getByRole('button', { name: 'Delete Mine' }).click()
  await page.getByRole('button', { name: 'Confirm Delete?' }).click()
  await page.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 10000 })
  console.log('[cloud-audit] Cleaned up temporary Cloud Verify Studio & Cloud Smoke Fork from preview.')

  // --- BEAT 7: Mobile 390px Incognito Responsive Check ---
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const mPage = await mobileCtx.newPage()
  mPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[mobile] ${msg.text()}`)
  })
  mPage.on('pageerror', (err) => pageErrors.push(`[mobile] ${err.message}`))
  await mPage.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 })
  await mPage.waitForSelector('h1:has-text("Analog Horizon")', { timeout: 15000 })
  await mPage.waitForTimeout(400)
  const mobileAudit = await mPage.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
    const cardOverflows = Array.from(document.querySelectorAll('section'))
      .filter((s) => s.scrollWidth > s.clientWidth + 2)
      .map((s) => (s.textContent || '').slice(0, 40))
    return { docOverflow, cardOverflows }
  })
  await mPage.screenshot({ path: path.join(SHOT_DIR, '06-studio-mobile.png'), fullPage: false })
  await mPage.locator('text=04 · 16-Step Sequencer').scrollIntoViewIfNeeded()
  await mPage.waitForTimeout(200)
  await mPage.screenshot({
    path: path.join(SHOT_DIR, '07-studio-mobile-sequencer.png'),
    fullPage: false,
  })
  await mobileCtx.close()
  if (mobileAudit.docOverflow || mobileAudit.cardOverflows.length > 0) {
    throw new Error(`Mobile 390px cloud overflow: ${JSON.stringify(mobileAudit)}`)
  }
  console.log('[cloud-audit] Beat 7 passed: Live Mobile 390px layout & sequencer cards clean.')
  }

  if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
    throw new Error(
      `Cloud browser errors: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)} http=${JSON.stringify(failedRequests)}`
    )
  }

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        appUrl: APP_URL,
        loadMs,
        rpcLatencyText,
        createdUserEmail,
        screenshotsDir: SHOT_DIR,
      },
      null,
      2
    )
  )
} finally {
  await browser?.close()
}
process.exit(0)
