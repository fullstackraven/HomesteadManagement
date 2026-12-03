import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, resolve, sep } from 'node:path'

test('offers a service worker update and preserves data through activation', async ({ page, context }) => {
  let release = 1
  let blockWorker = false
  const currentRoot = resolve('dist')
  // Use the previous release's actual artifacts for upgrade verification when available.
  const previousRoot = resolve(process.env.HOMESTEAD_PREVIOUS_BUILD ?? currentRoot)
  const base = '/HomesteadManagement/'
  const headers: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  }
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const root = release === 1 ? previousRoot : currentRoot
    const path = resolve(root, url.pathname.slice(base.length) || 'index.html')
    if (!url.pathname.startsWith(base) || !path.startsWith(root + sep)) { response.writeHead(404).end(); return }
    if (blockWorker && url.pathname === base + 'sw.js') { response.writeHead(503).end(); return }
    try {
      const contents = await readFile(path)
      response.setHeader('Cache-Control', 'no-store')
      response.setHeader('Content-Type', headers[extname(path)] ?? 'application/octet-stream')
      response.end(url.pathname === base + 'sw.js' ? Buffer.concat([contents, Buffer.from('\n// Test release ' + release)]) : contents)
    } catch { response.writeHead(404).end() }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`
    await page.goto(url)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    const checkbox = page.getByRole('checkbox', { name: 'Own ABC fire extinguishers' })
    await checkbox.check()
    await page.getByRole('button', { name: 'ABC fire extinguishers', exact: true }).click()
    await page.getByLabel('Equipment notes').fill('Keep this service tag')
    const otherTab = await context.newPage()
    await otherTab.goto(url)
    await otherTab.getByRole('button', { name: 'Portable generator', exact: true }).click()
    await otherTab.getByLabel('Equipment notes').fill('Keep this other draft')
    release = 2
    blockWorker = true
    const failedUpdate = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      try { await registration.update(); return false }
      catch { return !!navigator.serviceWorker.controller && !registration.waiting }
    })
    expect(failedUpdate).toBe(true)
    await expect(page.getByLabel('Equipment notes')).toHaveValue('Keep this service tag')
    blockWorker = false
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      await registration.update()
    })
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting)
    await expect(page.getByRole('button', { name: 'Update now' })).toHaveCount(0)
    await expect(page.getByLabel('Equipment notes')).toHaveValue('Keep this service tag')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('button', { name: 'Update now' })).toBeVisible()
    const loaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Update now' }).click()
    await loaded
    await expect(otherTab.getByLabel('Equipment notes')).toHaveValue('Keep this other draft')
    await expect(checkbox).toBeChecked()
    await page.getByRole('button', { name: 'ABC fire extinguishers', exact: true }).click()
    await expect(page.getByLabel('Equipment notes')).toHaveValue('Keep this service tag')
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('link', { name: 'Calendar', exact: true }).click()
    await page.getByRole('button', { name: 'New Event', exact: true }).click()
    const title = page.getByRole('textbox', { name: 'Event name' })
    await title.fill('Update-time Calendar draft')
    await page.getByRole('button', { name: 'Save event' }).click()
    await page.locator('.calendar-agenda .calendar-event').filter({ hasText: 'Update-time Calendar draft' }).click()
    await title.fill('Keep this Calendar draft')
    release = 3
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting)
    const canceledUpdate = page.waitForEvent('dialog').then(async dialog => {
      expect(dialog.message()).toContain('Discard unsaved changes?')
      await dialog.dismiss()
    })
    await page.getByRole('button', { name: 'Update now' }).click()
    await canceledUpdate
    await expect(title).toHaveValue('Keep this Calendar draft')
    expect(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting)).toBe(true)
    await title.fill('Update-time Calendar draft')
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.getByRole('link', { name: 'Inventory', exact: true }).click()
    await context.setOffline(true)
    await page.reload()
    await expect(checkbox).toBeChecked()
    for (const name of ['Overview', 'Inventory', 'Transactions', 'Calendar', 'Settings']) {
      await page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    }
    await page.getByRole('navigation').getByRole('link', { name: 'Calendar', exact: true }).click()
    await page.getByRole('button', { name: 'Seasonal Planner', exact: true }).click()
    await expect(page.getByRole('searchbox', { name: 'Search seasonal guidance' })).toBeVisible()
  } finally { server.close() }
})
