import { expect, test } from '@playwright/test'
import { backup } from '../src/backup'
import { reportedInventory } from './inventoryMetrics.fixture'

test('Overview and Inventory agree on the reported counts and update after an ownership change', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/HomesteadManagement/#settings')
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await page.getByLabel('Import JSON backup', { exact: true }).setInputFiles({
    name: 'metrics.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup(reportedInventory()))),
  })
  await page.getByRole('button', { name: 'Replace current inventory' }).click()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  const card = page.getByRole('region', { name: 'Inventory' })
  await expect(card.getByRole('button', { name: '539 Active' })).toBeVisible()
  await expect(card.getByRole('button', { name: '349 Owned' })).toBeVisible()
  await expect(card.getByText('65%', { exact: true })).toBeVisible()
  await expect(card.getByText('344 of 532 non-livestock entries owned')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Livestock · 13 animals · 4 species' })).toBeVisible()
  await card.getByRole('button', { name: 'View Inventory' }).click()
  const summary = page.getByRole('button', { name: 'Livestock · 13 animals · 4 species' })
  await expect(page.getByText('349 / 539')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Equipment coverage', exact: true })).toHaveAttribute('aria-valuenow', '65')
  await expect(page.getByText('344 of 532 non-livestock entries owned')).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss message' }).click()
  await page.screenshot({ path: info.outputPath('inventory-metrics-mobile.png') })
  await summary.click()
  await expect(page.getByRole('button', { name: 'Livestock ×' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Test flock', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Former sheep', exact: true })).toHaveCount(0)
  await page.getByLabel('Show inactive livestock').click()
  await expect(page.getByRole('button', { name: 'Former sheep', exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Livestock coverage' })).toHaveCount(0)
  await expect(page.getByText('349 / 539')).toBeVisible()
  await page.getByRole('button', { name: 'Livestock ×' }).click()
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('ABC fire extinguishers')
  await page.getByRole('checkbox', { name: 'Own ABC fire extinguishers' }).uncheck()
  await expect(page.getByText('348 / 539')).toBeVisible()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(card.getByRole('button', { name: '348 Owned' })).toBeVisible()
  await expect(card.getByText('343 of 532 non-livestock entries owned')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
