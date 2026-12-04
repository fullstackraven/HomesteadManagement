import { chromium } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.HOMESTEAD_CHROMIUM })
const base = process.env.HOMESTEAD_BENCH_URL ?? 'http://localhost:4173/HomesteadManagement/'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const link = (page, name) => page.getByRole('link', { name, exact: true })
async function time(action) {
  const start = performance.now()
  await action()
  return Math.round(performance.now() - start)
}
try {
  for (const units of [24, 4326]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await page.goto(base + '#settings')
    await page.getByLabel('Import JSON backup').setInputFiles('/tmp/homestead-phase5-fixture-' + units + '.json')
    await button(page, 'Replace current inventory').click()
    await page.getByText('Backup restored.', { exact: true }).waitFor()
    const results = {}
    for (let run = 0; run < 3; run++) {
      const timed = async (label, action) => (results[label] ??= []).push(await time(action))
      await timed('startup to Overview', async () => {
        await page.goto(base + '?bench=' + run + '#overview')
        await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor()
      })
      await timed('Inventory navigation', async () => {
        await link(page, 'Inventory').click()
        await page.getByRole('heading', { name: 'Inventory', exact: true }).waitFor()
      })
      await timed('Search and render', async () => {
        await page.getByLabel('Search inventory').fill('Synthetic group 0')
        await page.getByRole('button', { name: /^Synthetic group 0\b/ }).waitFor()
      })
      await timed('Group render', async () => {
        await page.getByRole('button', { name: /^Synthetic group 0\b/ }).click()
        await button(page, 'Manage group').click()
        await page.getByLabel('Search members').waitFor()
      })
      await timed('Individual profile render', async () => {
        await button(page, 'Synthetic unit 0').click()
        await page.getByRole('heading', { name: 'Synthetic unit 0', exact: true }).waitFor()
      })
    }
    console.log(units, JSON.stringify(results))
    await context.close()
  }
} finally { await browser.close() }
