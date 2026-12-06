import { expect, test } from '@playwright/test'
import { backup } from '../src/backup'
import { reportedInventory } from './inventoryMetrics.fixture'

test('manages existing livestock subcategories from the dedicated page', async ({ page }, info) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/HomesteadManagement/#settings')
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await page.getByLabel('Import JSON backup').setInputFiles({
    name: 'inventory.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup(reportedInventory()))),
  })
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await button('Replace current inventory').click()
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await button('Livestock').click()
  await button('Organize livestock lists').click()
  const lists = page.locator('.overview-card').filter({ has: page.getByRole('heading', { name: 'Livestock lists' }) })
  await lists.locator('summary').filter({ hasText: /^Livestock$/ }).click()
  await lists.getByRole('button', { name: 'Add subcategory', exact: true }).click()
  await page.getByLabel('Subcategory name').fill('Grow-out group')
  await button('Create subcategory').click()
  await expect(button(/Grow-out group 0 active animals/)).toBeVisible()
  await lists.getByRole('button', { name: 'Test flock', exact: true }).click()
  await button('Edit').click()
  const subcategory = page.getByRole('combobox', { name: 'Subcategory', exact: true })
  await subcategory.selectOption({ label: 'Grow-out group' })
  await button('Save group').click()
  await expect(button('Save group')).toHaveCount(0)
  await button('Back to Livestock').click()
  await expect(button(/Grow-out group 8 active animals/)).toBeVisible()
  await button('Subcategory actions for Grow-out group').click()
  await page.getByRole('menuitem', { name: 'Rename subcategory' }).click()
  await page.getByLabel('Subcategory name').fill('Winter pens')
  await button('Save name').click()
  await expect(button(/Winter pens 8 active animals/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('livestock-subcategories-mobile.png') })
  await button('Subcategory actions for Winter pens').click()
  await page.getByRole('menuitem', { name: 'Delete subcategory' }).click()
  await expect(page.getByRole('combobox', { name: 'Move livestock to' }).locator('option:checked')).toHaveText('Move to parent list')
  await button('Confirm deletion').click()
  await expect(lists.getByRole('button', { name: 'Test flock', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Livestock population' })).toContainText('13')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('keeps ordinary inventory items in the parent list until explicitly assigned', async ({ page }) => {
  await page.goto('/HomesteadManagement/')
  const category = page.locator('.category').filter({
    has: page.getByRole('button', { name: /^Home & Emergency Preparedness/ }),
  })
  const item = category.getByRole('button', { name: 'ABC fire extinguishers', exact: true })
  const directItem = category.locator(':scope > .equipment-list').getByRole('button', {
    name: 'ABC fire extinguishers', exact: true,
  })
  await expect(directItem).toBeVisible()
  await category.getByRole('button', { name: 'Add subcategory', exact: true }).click()
  await category.getByLabel('Subcategory name').fill('Safety equipment')
  await category.getByRole('button', { name: 'Create subcategory', exact: true }).click()
  const group = category.getByRole('button', { name: /Safety equipment.*0 of/ })
  await expect(group).toBeVisible()
  await expect(directItem).toBeVisible()
  await expect(category.getByRole('button', { name: /Uncategorized/ })).toHaveCount(0)

  await item.click()
  const subcategory = page.getByRole('combobox', { name: 'Subcategory', exact: true })
  await subcategory.selectOption({ label: 'Safety equipment' })
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(directItem).toHaveCount(0)
  const assigned = category.getByRole('button', { name: /Safety equipment.*of 1 owned/ })
  if (await assigned.getAttribute('aria-expanded') === 'false') await assigned.click()
  await expect(category.locator('.livestock-group').getByRole('button', {
    name: 'ABC fire extinguishers', exact: true,
  })).toBeVisible()

  await item.click()
  await subcategory.selectOption('')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(directItem).toBeVisible()
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('fire extinguishers')
  await expect(directItem).toBeVisible()
  await expect(page.getByText('0 / 674')).toBeVisible()
})
