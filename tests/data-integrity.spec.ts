import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { backup, parseBackup } from '../src/backup'
import { initialData } from '../src/model'

const base = '/HomesteadManagement/'
const label = 'ABC fire extinguishers'

test('rejects stale saves across tabs and preserves a deleted default marker in the export', async ({ page, context }) => {
  await page.goto(base + '#inventory')
  await page.getByRole('button', { name: label, exact: true }).click()
  const draft = page.getByRole('textbox', { name: 'Equipment notes' })
  await draft.fill('Unsaved first-tab note')
  const other = await context.newPage()
  await other.goto(base + '#inventory')
  await other.getByRole('button', { name: label, exact: true }).click()
  await other.getByRole('textbox', { name: 'Equipment notes' }).fill('Committed second-tab note')
  await other.getByRole('button', { name: 'Save changes' }).click()
  await expect(other.getByRole('heading', { name: 'Inventory' })).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('alert')).toContainText('changed elsewhere')
  await expect(draft).toHaveValue('Unsaved first-tab note')

  await other.getByRole('button', { name: label, exact: true }).click()
  await expect(other.getByRole('textbox', { name: 'Equipment notes' })).toHaveValue('Committed second-tab note')
  other.once('dialog', dialog => dialog.accept())
  await other.getByRole('button', { name: 'Delete item' }).click()
  await expect(other.getByRole('heading', { name: 'Inventory' })).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('alert')).toContainText('deleted elsewhere')
  await expect(draft).toHaveValue('Unsaved first-tab note')

  await other.getByRole('link', { name: 'Settings' }).click()
  const downloadEvent = other.waitForEvent('download')
  await other.getByRole('button', { name: 'Export JSON backup' }).click()
  const exported = parseBackup(await readFile((await (await downloadEvent).path()), 'utf-8'))
  expect(exported.deletedDefaults).toContain('default-1-1-1')
  expect(exported.items.some(item => item.name === label)).toBe(false)
})

test('offers a deliberate restore for a backup with a conflicting deletion marker', async ({ page }) => {
  await page.goto(base + '#settings')
  const data = initialData()
  const first = data.items[0]
  const source = JSON.stringify(backup({ ...data, deletedDefaults: [first.id] }))
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await page.getByLabel('Import JSON backup').setInputFiles({
    name: 'diagnostic.json', mimeType: 'application/json', buffer: Buffer.from(source),
  })
  await expect(page.getByText(first.name + ' (' + first.id + ')')).toBeVisible()
  await page.getByRole('button', { name: 'Recover backup and replace current inventory' }).click()
  await expect(page.getByRole('status').getByText('Backup restored.')).toBeVisible()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON backup' }).click()
  const restored = parseBackup(await readFile((await (await downloadEvent).path()), 'utf-8'))
  expect(restored.deletedDefaults).not.toContain(first.id)
  expect(restored.items.some(item => item.id === first.id)).toBe(true)
})

test('rejects stale recurring event edits opened in another tab', async ({ page, context }) => {
  await page.goto(base + '#calendar')
  await page.getByRole('button', { name: 'New Event', exact: true }).click()
  await page.getByRole('textbox', { name: 'Event name' }).fill('Recurring audit task')
  await page.getByRole('combobox', { name: 'Repeat', exact: true }).selectOption('Weekly')
  await page.getByRole('button', { name: 'Save event', exact: true }).click()

  const edit = async (tab: typeof page, title: string) => {
    await tab.locator('.calendar-agenda .calendar-event').filter({ hasText: 'Recurring audit task' }).click()
    await tab.getByRole('textbox', { name: 'Event name' }).fill(title)
  }
  await edit(page, 'Stale task title')
  const other = await context.newPage()
  await other.goto(base + '#calendar')
  await edit(other, 'Committed task title')
  await other.getByRole('button', { name: 'Save event', exact: true }).click()
  await expect(other.locator('.calendar-agenda')).toContainText('Committed task title')
  await page.getByRole('button', { name: 'Save event', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Calendar series changed elsewhere')
  await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Stale task title')
})
