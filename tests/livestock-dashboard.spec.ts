import { addDays, localDate } from '../src/model'
import { expect, test } from '@playwright/test'
import { backup } from '../src/backup'
import { reportedInventory } from './inventoryMetrics.fixture'

for (const [width, scheme] of [[375, 'light'], [390, 'dark']] as const) {
  test(`opens independent equipment and livestock pages in ${scheme} mode`, async ({ page, context }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await page.emulateMedia({ colorScheme: scheme })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto('/HomesteadManagement/#settings')
    await button('Restore backup').click()
    const fixture = reportedInventory()
    const date = addDays(localDate(), 1)
    fixture.events.push({
      id: 'flock-care', type: 'Livestock care', title: 'Clean chicken waterers', date,
      itemId: 'animal-0', equipmentName: 'Test flock', notes: '', recurrence: null,
      anchorDay: Number(date.slice(8)), cutoff: null, exceptions: [],
    })
    await page.getByLabel('Import JSON backup').setInputFiles({ name: 'farm.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup(fixture))) })
    await button('Replace current inventory').click()
    await page.getByRole('link', { name: 'Inventory', exact: true }).click()
    await expect(page.getByText('Property & farm management')).toBeVisible()
    await expect(page.getByText('344 / 532')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath('equipment.png') })
    await page.getByLabel('Search inventory').fill('fire extinguishers')
    await button('Livestock').click()
    await expect(page).toHaveURL(/#livestock$/)
    await expect(page.getByLabel('Search livestock')).toHaveValue('')
    const population = page.getByRole('region', { name: 'Livestock population' })
    await expect(population.getByText('13', { exact: true })).toBeVisible()
    await expect(population.getByText('4', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Clean chicken waterers/ })).toBeVisible()
    await page.screenshot({ path: info.outputPath('dashboard.png') })
    await page.getByRole('button', { name: /^Chickens 9 active animals/ }).click()
    await page.locator('.livestock-species').screenshot({ path: info.outputPath('species.png') })
    await page.getByLabel('Search livestock').fill('Test flock')
    await expect(button('Test flock')).toBeVisible()
    await button('Test flock').click()
    await expect(page.getByRole('heading', { name: 'Test flock' })).toBeVisible()
    await page.screenshot({ path: info.outputPath('group.png') })
    await button('Back to Livestock').click()
    await expect(page.getByLabel('Search livestock')).toHaveValue('Test flock')
    await page.getByRole('group', { name: 'Inventory and livestock' }).getByRole('button', { name: 'Inventory' }).click()
    await expect(page.getByLabel('Search inventory')).toHaveValue('fire extinguishers')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await context.setOffline(true)
    await page.goto('/HomesteadManagement/#livestock')
    await expect(page.getByRole('heading', { name: 'Livestock', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test('creates a livestock profile and opens scheduled care in the Calendar', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/HomesteadManagement/#livestock')
  await button('Add animal').click()
  await page.getByLabel('Item name', { exact: true }).fill('Farm test goat')
  await page.getByLabel('Species', { exact: true }).fill('Goat')
  await page.getByLabel('Current animal quantity').fill('1')
  await button('Save changes').click()
  await expect(page).toHaveURL(/#livestock$/)
  await expect(page.getByRole('region', { name: 'Livestock population' }).getByText('Goats 1')).toBeVisible()
  await button('Schedule').click()
  await page.getByRole('combobox', { name: 'Animal or group' }).selectOption({ label: 'Farm test goat' })
  await page.getByLabel('Event name').fill('Check goat housing')
  await button('Save event').click()
  await page.getByRole('button', { name: /Check goat housing/ }).click()
  await expect(page).toHaveURL(/#calendar$/)
  await expect(page.getByRole('button', { name: 'Open livestock' })).toBeVisible()
  await button('Open livestock').click()
  await expect(page).toHaveURL(/#livestock$/)
  await expect(page.getByRole('heading', { name: 'Farm test goat' })).toBeVisible()
})
