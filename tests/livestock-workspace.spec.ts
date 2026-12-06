import { expect, test } from '@playwright/test'
import { initialData, newItem } from '../src/model'
import { livestockDefaults } from '../src/livestock'
import { validatedBackup } from '../src/backup'

for (const variant of [{ theme: 'light', width: 375 }, { theme: 'dark', width: 390 }] as const) {
  test('keeps secondary livestock workspaces compact in ' + variant.theme, async ({ page }, info) => {
    test.setTimeout(60000)
    const data = initialData()
    const category = data.categories[0].id
    const group = { ...newItem(category, 'workspace-hens'), name: 'Heritage laying hens – Orchard Ridge management group',
      type: 'Livestock' as const, status: 'Owned' as const, quantity: null, trackingMode: 'Individual' as const,
      livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Chicken' } }
    data.items.push(group)
    for (const [index, name] of ['Basket', 'Hawk', 'Midnight', 'Whitey'].entries()) {
      data.items.push({ ...newItem(category, 'workspace-hen-' + index), name, type: 'Livestock', status: 'Owned', quantity: 1,
        collectionId: group.id, livestock: { ...livestockDefaults, species: 'Chicken', breed: index === 3 ? 'Orpington' : 'Rhode Island Red', sex: 'Female', purpose: 'Egg production' } })
    }
    const mixed = { ...group, id: 'workspace-pigs', name: 'Spring piglets – Orchard Ridge',
      livestock: { ...group.livestock, species: 'Pig', breed: 'Kunekune' } }
    data.items.push(mixed)
    for (let index = 0; index < 12; index++) {
      data.items.push({ ...newItem(category, 'workspace-pig-' + index), name: 'Piglet ' + (index + 1), type: 'Livestock', status: 'Owned', quantity: 1,
        collectionId: mixed.id, livestock: { ...livestockDefaults, species: 'Pig', purpose: index < 8 ? 'For sale' : index < 10 ? 'Processing' : 'Breeding' } })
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
    await expect(page.getByRole('region', { name: 'Group details' }).locator('.group-quantity')).toHaveText('4')
    await expect(page.getByRole('button', { name: /Egg production 4/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Breeding 0|Processing 0|For sale 0/ })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(variant.width)
    await page.screenshot({ path: info.outputPath('laying-hens.png'), fullPage: true, style: '.toast { visibility: hidden }' })
    await button('Basket').click()
    await expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible()
    const groupRow = page.locator('.profile-facts-rows').getByRole('button', { name: group.name })
    await expect(groupRow).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(variant.width)
    await page.screenshot({ path: info.outputPath('chicken-profile.png'), fullPage: true, style: '.toast { visibility: hidden }' })
    await button('Edit').click()
    await page.getByLabel('Animal name').fill('Discard this edit')
    page.once('dialog', dialog => dialog.dismiss())
    await button('Back to profile').click()
    await expect(page.getByRole('heading', { name: 'Edit animal' })).toBeVisible()
    page.once('dialog', dialog => dialog.accept())
    await button('Cancel').click()
    await expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible()
    await button('Back to group').click()
    await expect(page.getByRole('heading', { name: group.name })).toBeVisible()
    await button('Edit').click()
    for (const width of [320, 375, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const born = await page.getByLabel('Birth date', { exact: true }).boundingBox()
      const acquired = await page.getByLabel('Acquisition date', { exact: true }).boundingBox()
      expect(born && acquired && born.y + born.height <= acquired.y && born.width === acquired.width).toBe(true)
    }
    await page.setViewportSize({ width: variant.width, height: 844 })
    await page.screenshot({ path: info.outputPath('group-edit.png'), fullPage: true, style: '.toast { visibility: hidden }' })
    await button('Cancel').click()
    await button('Back to Livestock').click()
    await page.getByLabel('Search livestock').fill(mixed.name)
    await button(mixed.name).click()
    await expect(page.getByRole('region', { name: 'Group details' }).locator('.group-quantity')).toHaveText('12')
    for (const name of ['For sale 8', 'Processing 2', 'Breeding 2']) await expect(button(name)).toBeVisible()
    await expect(page.getByRole('button', { name: 'More group actions' })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('mixed-purpose.png'), fullPage: true, style: '.toast { visibility: hidden }' })
  })
}
