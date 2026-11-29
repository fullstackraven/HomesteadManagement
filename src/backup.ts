import { defaultPrefs, newItem, priorities, statuses, sorts, pages, localDate, normalizePurchaseIntent, unitsNeeded, type Data, type Item } from './model'

const schemaVersion = 2
export const backup = (data: Data) => ({ ...data, schemaVersion, exportedAt: new Date().toISOString() })
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string'
const text = (value: unknown) => string(value) && value.trim().length > 0
const iso = (value: unknown) => string(value) && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))
export function validDate(value: unknown) {
  if (!string(value) || !/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}
const amount = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000000)
const integer = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const members = (values: readonly string[], candidate: unknown) => string(candidate) && values.includes(candidate)
const dateFields = ['purchaseDate', 'lastService', 'nextService']
const shape = (value: Record<string, unknown>, template: Record<string, unknown>) =>
  Object.entries(template).every(([key, sample]) => sample === null ? amount(value[key]) : typeof sample === typeof value[key])

export function validItem(value: unknown): value is Item {
  return object(value) && shape(value, newItem('', 'validation', '')) &&
    text(value.id) && text(value.name) && text(value.categoryId) &&
    members(priorities, value.priority) && members(statuses, value.status) &&
    dateFields.every(key => value[key] === '' || validDate(value[key])) &&
    ['quantity', 'desired'].every(key => value[key] === null || integer(value[key])) &&
    (value.interval === null || (integer(value.interval) && Number(value.interval) >= 1 && Number(value.interval) <= 36525)) &&
    iso(value.created) && iso(value.modified)
}
const unique = (ids: unknown[]) => new Set(ids).size === ids.length

export function parseBackup(source: string): Data {
  const data: unknown = JSON.parse(source)
  if (!object(data) || (data.schemaVersion !== 1 && data.schemaVersion !== schemaVersion)) throw new Error('Unsupported backup schema version.')
  const { categories, services, deletedDefaults, prefs, exportedAt } = data
  const items = data.schemaVersion === 1 && Array.isArray(data.items)
    ? data.items.map(item => object(item) ? normalizePurchaseIntent(item) : item) : data.items
  if (!Array.isArray(categories) || !categories.every(c => object(c) && text(c.id) && text(c.name) && integer(c.order) && typeof c.archived === 'boolean') ||
      !Array.isArray(items) || !items.every(validItem) || !Array.isArray(services) || !Array.isArray(deletedDefaults) ||
      !object(prefs) || !shape(prefs, defaultPrefs) || !iso(exportedAt)) throw new Error('The backup contains invalid or incomplete records.')
  const categoryIds = new Set(categories.map(category => category.id))
  const itemIds = new Set(items.map(item => item.id))
  if (categoryIds.size !== categories.length || itemIds.size !== items.length ||
      !items.every(item => categoryIds.has(item.categoryId)) ||
      !services.every(s => object(s) && text(s.id) && string(s.itemId) && itemIds.has(s.itemId) && validDate(s.date) && string(s.notes) && amount(s.cost) && amount(s.hours)) ||
      !unique(services.map(s => s.id)) || !unique(deletedDefaults) ||
      !deletedDefaults.every(id => string(id) && /^default-\d+-\d+-\d+$/.test(id) && !itemIds.has(id))) {
    throw new Error('The backup contains duplicate IDs or broken record references.')
  }
  if (!members(['Light', 'Dark', 'System'], prefs.appearance) || !members(pages, prefs.page) ||
      !members(sorts, prefs.sort) || !members(['All', ...priorities], prefs.priority) ||
      !Array.isArray(prefs.expanded) || !prefs.expanded.every(text) ||
      (prefs.lastBackup !== '' && !iso(prefs.lastBackup)) || !integer(prefs.reminder) || Number(prefs.reminder) > 3650) {
    throw new Error('The backup contains invalid preferences.')
  }
  return { items, categories, services, deletedDefaults, prefs } as Data
}

export function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
export function downloadBackup(data: Data, kind = 'Backup') {
  download(JSON.stringify(backup(data), null, 2), `HomesteadManagement-${kind}-${localDate()}.json`, 'application/json')
}
const csvCell = (value: unknown) => {
  const raw = String(value ?? '')
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r]/.test(raw) ? "'" + raw : raw
  return '"' + safe.replaceAll('"', '""') + '"'
}
export function csv(items: Item[], data: Data) {
  const fields = Object.keys(newItem('', 'fields', '')) as (keyof Item)[]
  const names = new Map(data.categories.map(category => [category.id, category.name]))
  return [['Category', ...fields], ...items.map(item => [names.get(item.categoryId), ...fields.map(field => item[field])])]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
}
export function listText(items: Item[], data: Data, format?: 'purchases') {
  const names = new Map(data.categories.map(category => [category.id, category.name]))
  if (format === 'purchases') return items.map(item => `[ ] ${item.name} — ${names.get(item.categoryId)} · ${item.priority} · ${unitsNeeded(item)} remaining`).join('\n')
  return items.map(item => `${item.status === 'Owned' ? '[x]' : '[ ]'} ${item.name} — ${names.get(item.categoryId)} · ${item.priority} · ${item.status}`).join('\n')
}
