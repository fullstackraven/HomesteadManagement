import { expect, test, type Page } from '@playwright/test'

const base = '/HomesteadManagement/'
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

test('positions menus above the dock and supports dismissal and keyboard navigation', async ({ page }, info) => {
  await page.goto(base)
  const lastMenu = page.getByRole('menu', { name: 'List actions for Consumables & Reserve Supplies' })
  for (const [id, position] of [['category-1', 'top'], ['category-8', 'middle'], ['category-20', 'bottom']]) {
    const group = page.locator('#' + id)
    await group.evaluate((el, block) => el.scrollIntoView({ block: block as ScrollLogicalPosition }),
      position === 'top' ? 'start' : position === 'bottom' ? 'nearest' : 'center')
    const button = group.getByRole('button', { name: /^List actions for/ })
    await button.click()
    const menu = page.getByRole('menu')
    const bounds = (await menu.boundingBox())!
    const dock = (await page.getByRole('navigation').boundingBox())!
    const anchor = (await button.boundingBox())!
    expect(bounds.y).toBeGreaterThanOrEqual(0)
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(375)
    expect(bounds.y + bounds.height).toBeLessThan(dock.y)
    if (position === 'top') expect(bounds.y).toBeGreaterThan(anchor.y)
    if (position === 'bottom') expect(bounds.y).toBeLessThan(anchor.y)
    await page.keyboard.press('End')
    await expect(menu.getByRole('menuitem', { name: 'Remove list' })).toBeFocused()
    if (position === 'bottom') await page.screenshot({ path: info.outputPath('bottom-category-menu.png') })
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(button).toBeFocused()
  }
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('#category-20').getByRole('button', { name: /^List actions for/ }).click()
  await expect(lastMenu).toBeVisible()
  const dock = (await page.getByRole('navigation').boundingBox())!
  const bounds = (await lastMenu.boundingBox())!
  expect(bounds.y + bounds.height).toBeLessThan(dock.y)
  await page.mouse.click(3, 5)
  await expect(lastMenu).toHaveCount(0)
  await page.setViewportSize({ width: 375, height: 320 })
  const last = page.locator('#category-20')
  await last.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await last.getByRole('button', { name: /^List actions for/ }).click()
  expect(await lastMenu.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
  await page.keyboard.press('End')
  const remove = lastMenu.getByRole('menuitem', { name: 'Remove list' })
  await expect(remove).toBeFocused()
  await expect(remove).toBeInViewport()
})

async function swipe(page: Page, id: string, direction: 'left' | 'right' | 'up') {
  const header = page.locator(`[id="${id}"] > .swipe-header`)
  await header.scrollIntoViewIfNeeded()
  const box = (await header.boundingBox())!
  const x = box.x + (direction === 'right' ? 40 : box.width * .67)
  const y = box.y + Math.min(24, box.height / 2)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 7; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
      x: x + (direction === 'up' ? 0 : (direction === 'left' ? -19 : 19) * i),
      y: y + (direction === 'up' ? -16 * i : 0),
    }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('swipes headers without expanding their rows and safely deletes an empty list', async ({ page }, info) => {
  await page.goto(base)
  const first = page.locator('#category-1')
  const second = page.locator('#category-2')
  await swipe(page, 'category-2', 'up')
  await expect(second).toHaveAttribute('data-swiped', 'false')
  await swipe(page, 'category-1', 'left')
  await expect(first).toHaveAttribute('data-swiped', 'true')
  await expect(first.getByRole('button', { name: /^Home & Emergency Preparedness/ })).toHaveAttribute('aria-expanded', 'true')
  await swipe(page, 'category-1', 'right')
  await expect(first).toHaveAttribute('data-swiped', 'false')
  await swipe(page, 'category-2', 'left')
  await expect(second.getByRole('button', { name: 'Archive', exact: true })).toBeVisible()
  await expect(second.getByRole('button', { name: /^Garage & Workshop/ })).toHaveAttribute('aria-expanded', 'false')
  await page.screenshot({ path: info.outputPath('swipe-actions.png'), animations: 'disabled' })
  await swipe(page, 'category-3', 'left')
  await expect(second).toHaveAttribute('data-swiped', 'false')
  await expect(page.locator('#category-3')).toHaveAttribute('data-swiped', 'true')
  await page.mouse.click(3, 5)
  await expect(page.locator('#category-3')).toHaveAttribute('data-swiped', 'false')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'New List' }).click()
  await page.getByLabel('List name').fill('Empty swipe list')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  const list = page.locator('.category').filter({ has: page.getByRole('button', { name: /^Empty swipe list/ }) })
  const id = (await list.getAttribute('id'))!
  await swipe(page, id, 'left')
  page.once('dialog', dialog => dialog.accept())
  await list.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(list).toHaveCount(0)
})

test('swipe archive can be restored and populated swipe delete requires reassignment', async ({ page }) => {
  await page.goto(base)
  const category = page.locator('#category-2')
  await swipe(page, 'category-2', 'left')
  await category.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(category).toHaveCount(0)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  const archived = page.getByLabel('Show archived equipment and categories')
  await archived.click()
  await expect(archived).toBeChecked()
  await page.getByRole('link', { name: 'Inventory' }).click()
  await swipe(page, 'category-2', 'left')
  await category.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(category.getByRole('button', { name: /^Garage & Workshop/ })).not.toContainText('(archived)')
  await swipe(page, 'category-2', 'left')
  await category.getByRole('button', { name: 'Delete', exact: true }).click()
  await category.getByRole('button', { name: 'Reassign and remove' }).click()
  await expect(category).toHaveCount(0)
  await page.getByLabel('Search inventory').fill('claw hammer')
  await expect(page.locator('#category-1').getByRole('checkbox', { name: 'Own Claw hammer' })).toBeVisible()
  await expect(page.getByText('0 / 674')).toBeVisible()
})
