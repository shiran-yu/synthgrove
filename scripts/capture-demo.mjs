import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const OUT = path.join(ROOT, 'runs', 'demo')
const APP_URL = process.env.CLOUD_APP_URL || 'https://preview-dpso--synthgrove.amplify.app'
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
  acceptDownloads: true,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(err.message))

const pause = (ms) => page.waitForTimeout(ms)
const shot = async (name) => page.screenshot({ path: path.join(OUT, name) })

try {
  console.log(`[capture] Recording anonymous live-preview footage from ${APP_URL}`)
  await page.goto(APP_URL, { waitUntil: 'networkidle', timeout: 30000 })
  await page.getByRole('button', { name: 'Play Groove' }).click()
  await page.waitForSelector('text=pgvector · Sonic Neighbors', { timeout: 15000 })
  await pause(2500)
  await shot('01-studio.png')

  // Deliberately slow, visible fader movement for the edit.
  const cutoff = page.getByRole('slider', { name: /Filter Cutoff/i }).first()
  if (await cutoff.count()) {
    const box = await cutoff.boundingBox()
    if (box) {
      await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.82, box.y + box.height / 2, { steps: 45 })
      await page.mouse.up()
    }
  }
  await pause(2200)

  await page.locator('aside button:has-text("Morph B")').first().click()
  await pause(1500)
  const morph = page.getByRole('slider', { name: /Morph|A\/B/i }).first()
  if (await morph.count()) {
    const box = await morph.boundingBox()
    if (box) {
      await page.mouse.move(box.x + 8, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2, { steps: 60 })
      await page.mouse.up()
    }
  }
  await pause(2200)
  await shot('02-morph.png')

  await page.getByRole('button', { name: 'Patch Tree' }).click()
  await page.getByRole('button', { name: /Play Evolution/ }).click()
  await pause(7200)
  await shot('03-evolution.png')
  const stopEvolution = page.getByRole('button', { name: 'Stop Evolution' })
  if (await stopEvolution.count()) await stopEvolution.click()

  await page.getByRole('button', { name: 'Timbre Atlas' }).click()
  await page.locator('#atlas-search').fill('rezonant')
  await page.getByRole('button', { name: 'Search Atlas' }).click()
  await page.getByText('Ranked Results (1)', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
  await pause(1800)
  await shot('04-atlas-result.png')

  await page.getByRole('button', { name: 'Studio' }).first().click()
  const [wav] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Export WAV' }).click(),
  ])
  await wav.saveAs(path.join(OUT, 'exported-loop.wav'))
  const [midi] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Export MIDI' }).click(),
  ])
  await midi.saveAs(path.join(OUT, 'exported-clip.mid'))
  await pause(1200)

  await page.getByRole('button', { name: /Inspect AWS Amplify Gen 3/ }).click()
  await pause(2500)
  await shot('05-inspector.png')
  await page.keyboard.press('Escape')
  await pause(1800)

  if (errors.length) throw new Error(`Browser errors during capture: ${JSON.stringify(errors)}`)
  console.log('[capture] Anonymous footage complete. Sign-in/fork/studio beats intentionally omitted: use an approved test account in the final recording.')
} finally {
  const video = page.video()
  await context.close()
  await browser.close()
  if (video) {
    const recorded = await video.path()
    const target = path.join(OUT, 'anonymous-screen-capture.webm')
    fs.copyFileSync(recorded, target)
    console.log(`[capture] Saved ${target}`)
  }
}
