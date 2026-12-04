import { expect, test, type Page } from '@playwright/test'

const base = '/HomesteadManagement/'
const first = 'Home & Emergency Preparedness'
const second = 'Garage & Workshop — Hand Tools'
const third = 'Garage & Workshop — Power Tools'
const order = (page: Page) => page.getByRole('list', { name: 'Inventory category order' }).getByRole('listitem')
const handle = (page: Page, name: string) => page.getByRole('button', { name: 'Reorder ' + name, exact: true })
const edit = (page: Page) => page.getByRole('button', { name: 'Edit', exact: true })
const normal = (page: Page) => page.locator('.categories > .category')

test('Edit suspends filters, restores expansion, cancels drafts and persists keyboard changes', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(base)
  const category = page.locator('#category-1').getByRole('button', { name: /^Home & Emergency Preparedness/ })
  await category.click()
  await expect(category).toHaveAttribute('aria-expanded', 'false')
  await page.getByLabel('Search inventory').fill('claw hammer')
  await page.getByRole('button', { name: 'Inventory filters' }).click()
  await page.getByRole('combobox', { name: 'Priority filter' }).selectOption('Essential')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await edit(page).click()
  await expect(order(page)).toHaveCount(21)
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeFocused()
  await expect(page.getByLabel('Search inventory')).toHaveCount(0)
  await expect(page.locator('.equipment-row, .swipe-header')).toHaveCount(0)
  await expect(order(page).first()).toContainText('0 of 24 owned')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.screenshot({ path: info.outputPath('inventory-edit-mobile.png') })
  await handle(page, first).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.reorder-lifted')).toBeVisible()
  // The drag library attaches its document keyboard listener in a zero-delay timer.
  await page.evaluate(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText(first + ', position 2 of 21.', { exact: true })).toBeAttached()
  await page.keyboard.press('Space')
  await expect(order(page).first()).toContainText(second)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByLabel('Search inventory')).toHaveValue('claw hammer')
  await expect(page.getByRole('button', { name: 'Essential ×' })).toBeVisible()
  await expect(normal(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(category).toHaveAttribute('aria-expanded', 'false')
  await edit(page).click()
  await expect(order(page).first()).toContainText(first)
  await handle(page, first).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.reorder-lifted')).toBeVisible()
  // The drag library attaches its document keyboard listener in a zero-delay timer.
  await page.evaluate(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText(first + ', position 2 of 21.', { exact: true })).toBeAttached()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(normal(page).first()).toHaveAttribute('id', 'category-2')
  await page.reload()
  await expect(normal(page).first()).toHaveAttribute('id', 'category-2')
  await expect(category).toHaveAttribute('aria-expanded', 'false')
  await category.click()
  await expect(page.locator('#category-1').getByRole('checkbox', { name: 'Own ABC fire extinguishers' })).toBeVisible()
})

test('desktop mouse drag lifts a category and moves it between adjacent rows', async ({ page }) => {
  await page.goto(base)
  await edit(page).click()
  const start = (await handle(page, first).boundingBox())!
  const end = (await handle(page, third).boundingBox())!
  await page.mouse.move(start.x + 22, start.y + 22)
  await page.mouse.down()
  await page.mouse.move(end.x + 22, end.y + 32, { steps: 10 })
  await expect(page.locator('.reorder-lifted')).toContainText(first)
  await page.mouse.up()
  await expect(order(page).nth(2)).toContainText(first)
  // The pointer sensor removes its click blocker 50 ms after a drop.
  await page.evaluate(() => new Promise<void>(resolve => setTimeout(resolve, 60)))
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(normal(page).nth(2)).toHaveAttribute('id', 'category-1')
})

test.describe('touch reordering', () => {
  test.use({ viewport: { width: 390, height: 720 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  test('drags from a handle and autoscrolls beyond the initial iPhone viewport', async ({ page }) => {
    await page.goto(base)
    await edit(page).tap()
    const button = handle(page, first)
    const box = (await button.boundingBox())!
    const dock = (await page.getByRole('navigation').boundingBox())!
    const x = box.x + 22
    const startY = box.y + 22
    const edge = dock.y - 12
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] })
    for (let step = 1; step <= 8; step++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: startY + (edge - startY) * step / 8 }] })
    }
    await expect(page.locator('.reorder-lifted')).toContainText(first)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(480)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
    const index = await order(page).evaluateAll(rows => rows.findIndex(row => row.getAttribute('data-category-id') === 'category-1'))
    expect(index).toBeGreaterThan(6)
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeInViewport()
    await page.evaluate(() => new Promise<void>(resolve => setTimeout(resolve, 60)))
    await page.getByRole('button', { name: 'Done', exact: true }).tap()
    await expect(normal(page).nth(index)).toHaveAttribute('id', 'category-1')
  })
})

test('Settings keeps configuration and backup controls without duplicate category or reference sections', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '#settings')
  for (const text of ['Category management', 'Install on iPhone', 'Privacy and storage', 'Equipment worth renting', 'GitHub repository']) {
    await expect(page.getByText(text, { exact: true })).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: /^Appearance/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export JSON backup' })).toBeVisible()
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByLabel('Import JSON backup')).toBeAttached()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Data recovery', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Export inventory CSV' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'About', exact: true }).click()
  await expect(page.getByText(/^Homestead Management \d+\.\d+\.\d+$/)).toBeVisible()
  await expect(page.getByLabel('Show Recommended Equipment')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.screenshot({ path: info.outputPath('settings-cleanup-mobile.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('link', { name: 'Overview' }).click()
  await expect(page.getByText('Recommended Equipment', { exact: true })).toHaveCount(0)
})
