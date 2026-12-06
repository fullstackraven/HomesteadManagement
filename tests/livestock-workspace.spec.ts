import { expect, test } from '@playwright/test'
import { initialData, newItem } from '../src/model'
import { livestockDefaults } from '../src/livestock'
import { validatedBackup } from '../src/backup'

for (const variant of [{ theme: 'light', width: 375 }, { theme: 'dark', width: 390 }] as const) {
  test('keeps secondary livestock workspaces compact in ' + variant.theme, async ({ page }, info) => {
    const data = initialData()
    const category = data.categories[0].id
    const group = { ...newItem(category, 'workspace-hens'), name: 'Heritage laying hens – Orchard Ridge management group',
      type: 'Livestock' as const, status: 'Owned' as const, quantity: null, trackingMode: 'Individual' as const,
      livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Chicken' } }
    data.items.push(group)
    for (const [index, name] of ['Basket', 'Hawk', 'Midnight', 'Whitey'].entries()) {
      data.items.push({ ...newItem(category, 'workspace-hen-' + index), name, type: 'Livestock', status: 'Owned', quantity: 1,
        collectionId: group.id, livestock: { ...livestockDefaults, species: 'Chicken', breed: 'Rhode Island Red', sex: 'Female', purpose: 'Egg production' } })
    }
    await page.emulateMedia({ colorScheme: variant.theme })
    await page.setViewportSize({ width: variant.width, height: 844 })
    await page.goto('/HomesteadManagement/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await button('Restore backup').click()
    await page.getByLabel('Import JSON backup').setInputFiles({ name: 'livestock.json', mimeType: 'application/json', buffer: Buffer.from(validatedBackup(data)) })
    await button('Replace current inventory').click()
    await page.getByRole('link', { name: 'Inventory', exact: true }).click()
    await button('Livestock').click()
    await page.getByLabel('Search livestock').fill(group.name)
    await button(group.name).click()
    await expect(page.getByText('4 active animals', { exact: true }).filter({ visible: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Egg production 4/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Breeding 0|Processing 0|For sale 0/ })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(variant.width)
    if (await button('Dismiss message').isVisible()) await button('Dismiss message').click()
    await page.screenshot({ path: info.outputPath('laying-hens.png'), fullPage: true })
    await button('Basket').click()
    await expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible()
    const groupRow = page.locator('.workspace-info').getByRole('button', { name: group.name })
    await expect(groupRow).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(variant.width)
    await page.screenshot({ path: info.outputPath('chicken-profile.png'), fullPage: true })
    await button('Edit').click()
    await page.getByLabel('Item name').fill('Discard this edit')
    page.once('dialog', dialog => dialog.dismiss())
    await button('Back to profile').click()
    await expect(page.getByRole('heading', { name: 'Edit animal' })).toBeVisible()
    page.once('dialog', dialog => dialog.accept())
    await button('Cancel').click()
    await expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible()
    await button('Back to group').click()
    await expect(page.getByRole('heading', { name: group.name })).toBeVisible()
  })
}
