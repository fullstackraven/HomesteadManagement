import { ordinalWeekdayDate } from './dates'
import { batchDepartures } from './batchLifecycle'
import { defaultPlanner } from './seasonal/model'
import { validPlanner, validSeasonYear } from './seasonal/state'
import { acquisitions, healthTypes, intendedPurposes, lifeStatuses, livestockDefaults, validAncestry, movements, pregnancyStatuses, sexes, weightUnits, type LivestockRecord } from './livestock'
import { itemTypes, itemTypeDefaults, defaultPrefs, newItem, priorities, statuses, sorts, pages, localDate, normalizePurchaseIntent, unitsNeeded, eventTypes, originKinds, trackingModes, stockReasons, collectionBalances, currentQuantity, type Data, type ManualEvent, type LegacyEvent, type EventFields, type OccurrenceException, type LegacyPurchase, type PurchaseTransaction, type Item, type Subcategory } from './model'

import { saleCents, type Sale } from './sales'
import { migrateEvent } from './recurrence'

import { actualCents, decimalCents, legacyLedger, MAX_PURCHASE_VALUE, plannedCents, synchronizePurchaseSummaries } from './purchaseLedger'

const schemaVersion = 18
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
const dateFields = ['purchaseDate', 'lastService', 'nextService', 'warrantyUntil']
const shape = (value: Record<string, unknown>, template: Record<string, unknown>) =>
  Object.entries(template).every(([key, sample]) => sample === undefined || (sample === null ? amount(value[key]) : typeof sample === typeof value[key]))

export function validItem(value: unknown): value is Item {
  return object(value) && (value.locationId === undefined || text(value.locationId)) && shape(value, { ...newItem('', 'validation', ''), livestock: undefined }) &&
    (value.trackingMode === undefined || (members(trackingModes, value.trackingMode) &&
      (value.type !== 'Livestock' || (value.trackingMode === 'Individual' && object(value.livestock) && value.livestock.tracking === 'Group' &&
        value.livestock.lifeStatus === 'Active')) &&
      (value.trackingMode === 'Quantity' || value.quantity === null) &&
      (value.trackingMode !== 'Quantity' || value.quantity === null || value.status === 'Not Applicable' ||
        (value.status === 'Owned') === (Number(value.quantity) > 0)))) &&
    (value.collectionId === undefined || (text(value.collectionId) && value.trackingMode === undefined &&
      !value.catalog && (value.quantity === 0 || value.quantity === 1) && (value.status !== 'Owned' || value.quantity === 1))) &&
    (value.origin === undefined || (object(value.origin) && text(value.origin.groupId) &&
      members(originKinds, value.origin.kind) && !value.trackingMode && !value.catalog)) &&
    (value.groupTransfers === undefined || (!value.trackingMode && !value.catalog && Array.isArray(value.groupTransfers) &&
      value.groupTransfers.every(row => object(row) && (row.from === null || text(row.from)) &&
        (row.to === null || text(row.to)) && row.from !== row.to && iso(row.at)))) &&
    (value.acquiredOn === undefined || value.type !== 'Livestock' && validDate(value.acquiredOn)) &&
    (value.type !== 'Livestock' || !(value.collectionId || value.origin || value.groupTransfers) ||
      (object(value.livestock) && value.livestock.tracking === 'Individual')) &&
    (!(value.origin || value.groupTransfers) || ((value.quantity === 0 || value.quantity === 1) &&
      (value.status !== 'Owned' || value.quantity === 1))) &&
    (value.stockAdjustments === undefined || (Array.isArray(value.stockAdjustments) &&
      value.stockAdjustments.every(row => object(row) && text(row.id) && iso(row.at) &&
        (row.before === null || boundedInteger(row.before, 0, MAX_PURCHASE_VALUE)) &&
        boundedInteger(row.after, 0, MAX_PURCHASE_VALUE) && members(stockReasons, row.reason)) &&
      unique(value.stockAdjustments.map(row => row.id)))) &&
    (value.subcategoryId == null || text(value.subcategoryId)) &&
    text(value.id) && text(value.name) && text(value.categoryId) &&
    members(itemTypes, value.type) && text(value.unit) && (value.reorderAt === null || integer(value.reorderAt)) &&
    members(priorities, value.priority) && members(statuses, value.status) &&
    dateFields.every(key => value[key] === '' || validDate(value[key])) &&
    ['quantity', 'desired'].every(key => value[key] === null || integer(value[key])) &&
    (value.interval === null || (integer(value.interval) && Number(value.interval) >= 1 && Number(value.interval) <= 36525)) &&
    (value.livestock === null ? value.type !== 'Livestock' : validLivestockProfile(value.livestock)) &&
    (value.type !== 'Livestock' || (object(value.livestock) &&
      (value.livestock.tracking !== 'Individual' || (value.quantity !== null && Number(value.quantity) <= 1)) &&
      (value.livestock.lifeStatus === 'Active' || (value.quantity === 0 && value.status !== 'Owned')))) &&
    iso(value.created) && iso(value.modified)
}
const unique = (ids: unknown[]) => new Set(ids).size === ids.length
const boundedInteger = (value: unknown, min: number, max: number) => integer(value) && Number(value) >= min && Number(value) <= max
function validEventFields(value: unknown): value is EventFields {
  return object(value) && text(value.title) && members(eventTypes, value.type) && validDate(value.date) &&
    (value.documentedTreatment === undefined || (value.documentedTreatment === true && value.type === 'Livestock care')) &&
    (value.documentedService === undefined || (value.documentedService === true && value.type === 'Maintenance')) &&
    (value.itemId === null || text(value.itemId)) && string(value.equipmentName) && string(value.notes)
}
const validInterval = (rule: unknown) => object(rule) && (rule.unit === 'days' || rule.unit === 'months') && boundedInteger(rule.step, 1, 365)
function validLegacyEvent(value: unknown): value is LegacyEvent {
  return object(value) && text(value.id) && boundedInteger(value.anchorDay, 1, 31) &&
    (value.recurrence === null || validInterval(value.recurrence)) &&
    (value.completedDate === '' || validDate(value.completedDate)) && validEventFields(value)
}
function validException(value: unknown): value is OccurrenceException {
  return object(value) && boundedInteger(value.index, 0, 10_000_000) && validDate(value.scheduledDate) &&
    (value.kind === 'delete' || (value.kind === 'skip' && (value.event === undefined || validEventFields(value.event))) ||
      (validEventFields(value.event) && (value.kind === 'override' ||
        (value.kind === 'complete' && validDate(value.completedDate) && string(value.completionNotes) &&
          (value.event.documentedService ? text(value.serviceId) : value.serviceId === undefined)))))
}
export function validEvent(value: unknown): value is ManualEvent {
  if (!object(value) || !text(value.id) || !boundedInteger(value.anchorDay, 1, 31) ||
      (value.cutoff !== null && !boundedInteger(value.cutoff, 0, 10_000_000)) ||
      !Array.isArray(value.exceptions) || !value.exceptions.every(validException) ||
      !unique(value.exceptions.map(exception => exception.index))) return false
  if (value.seasonal !== undefined && (!object(value.seasonal) || !text(value.seasonal.id) || !validSeasonYear(value.seasonal.year))) return false
  const rule = value.recurrence
  if (!validEventFields(value)) return false
  const pattern = object(rule) ? rule.monthlyWeekday : undefined
  if (pattern !== undefined && (!object(pattern) || !object(rule) || rule.unit !== 'months' || rule.basis !== 'scheduled' ||
      ![-1, 1, 2, 3, 4].some(ordinal => ordinal === pattern.ordinal) || !boundedInteger(pattern.weekday, 0, 6) ||
      ordinalWeekdayDate(value.date, 0, pattern as import('./model').MonthlyWeekday) !== value.date)) return false
  return (rule === null || (object(rule) && validInterval(rule) && members(['scheduled', 'completion'], rule.basis) &&
    (rule.until === '' || (string(rule.until) && validDate(rule.until) && string(value.date) && rule.until >= value.date)) &&
    (rule.count === null || boundedInteger(rule.count, 1, 10_000_000))))
}

function validLegacyPurchase(value: unknown): value is LegacyPurchase {
  return object(value) && text(value.id) && (value.itemId === null || text(value.itemId)) &&
    text(value.equipmentName) && validDate(value.date) && amount(value.price)
}
export function validPurchase(value: unknown): value is PurchaseTransaction {
  return object(value) && string(value.categoryName) && string(value.retailer) && string(value.notes) &&
    (value.recordedAt === '' || iso(value.recordedAt)) &&
    (value.quantity === null || boundedInteger(value.quantity, 1, MAX_PURCHASE_VALUE)) && validLegacyPurchase(value)
}

export function validSale(value: unknown): value is Sale {
  return object(value) && text(value.id) && (value.itemId === null || text(value.itemId)) &&
    text(value.itemName) && string(value.categoryName) && string(value.itemType) && validDate(value.date) &&
    boundedInteger(value.quantity, 1, MAX_PURCHASE_VALUE) && amount(value.price) && string(value.buyer) &&
    (value.batch === undefined || (validSaleBatch(value.batch, value.quantity, value.price, value.itemType) &&
      (!object(value.batch) || value.batch.voided !== true || value.adjusted === false))) &&
    string(value.notes) && typeof value.adjusted === 'boolean' && (value.stockTracking === undefined || members(['Individual', 'Group'], value.stockTracking)) && iso(value.created) && iso(value.modified)
}

function validSaleBatch(value: unknown, quantity: unknown, price: unknown, type: unknown) {
  if (!object(value) || type !== 'Livestock' || price !== null ||
      (value.voided !== undefined && value.voided !== true) ||
      (value.totalCents !== null && !boundedInteger(value.totalCents, 0, MAX_PURCHASE_VALUE * 100)) ||
      !Array.isArray(value.members) || value.members.length !== quantity || value.members.length > 1000 ||
      !value.members.every(member => object(member) && text(member.itemId) && text(member.name) &&
        (member.cents === undefined || boundedInteger(member.cents, 0, MAX_PURCHASE_VALUE * 100))) ||
      !unique(value.members.map(member => member.itemId))) return false
  const allocated = value.members.filter(member => member.cents !== undefined)
  return !allocated.length || (allocated.length === value.members.length &&
    allocated.reduce((sum, member) => sum + member.cents, 0) === value.totalCents)
}

const optionalDate = (value: unknown) => value === '' || validDate(value)
function validLivestockProfile(value: unknown) {
  return object(value) && (value.purpose === undefined || (value.tracking === 'Individual' && members(intendedPurposes, value.purpose))) &&
    (value.damId === undefined || text(value.damId)) &&
    (value.sireId === undefined || text(value.sireId)) && members(['Individual', 'Group'], value.tracking) && string(value.species) &&
    string(value.breed) && members(sexes, value.sex) && optionalDate(value.birth) && typeof value.estimatedBirth === 'boolean' &&
    optionalDate(value.acquired) && members(acquisitions, value.acquisition) && string(value.tag) && members(lifeStatuses, value.lifeStatus)
}
export function validLivestockRecord(value: unknown): value is LivestockRecord {
  if (!object(value) || !text(value.id) || !(value.itemId === null || text(value.itemId)) ||
      !text(value.animalName) || !validDate(value.date) || !string(value.notes) || !iso(value.modified)) return false
  switch (value.kind) {
    case 'health': return members(healthTypes, value.treatment) &&
      ['name', 'dose', 'doseUnit', 'method', 'provider'].every(key => string(value[key])) &&
      ['meatUntil', 'milkUntil', 'followUp'].every(key => optionalDate(value[key])) &&
      (value.recipients === undefined || (Array.isArray(value.recipients) && value.recipients.length > 0 && value.recipients.length <= 1000 &&
        value.recipients.every(row => object(row) && text(row.itemId) && text(row.name) && string(row.dose) &&
          string(row.doseUnit) && string(row.notes)) && unique(value.recipients.map(row => row.itemId)))) &&
      (value.occurrenceKey === undefined || text(value.occurrenceKey)) &&
      (value.additionalAnimals === undefined || (Array.isArray(value.additionalAnimals) && value.additionalAnimals.every(link =>
        object(link) && (link.itemId === null || text(link.itemId)) && text(link.name))))
    case 'breeding': return string(value.partner) && (value.partnerId === null || text(value.partnerId)) &&
      members(pregnancyStatuses, value.pregnancy) && (value.offspringRecorded === undefined || typeof value.offspringRecorded === 'boolean') && optionalDate(value.expected) && optionalDate(value.delivered) &&
      (value.born === null || integer(value.born)) && (value.surviving === null || integer(value.surviving)) &&
      (value.born === null || value.surviving === null || Number(value.surviving) <= Number(value.born))
    case 'weight': return value.weight !== null && amount(value.weight) && Number(value.weight) > 0 && members(weightUnits, value.unit)
    case 'movement': return members(movements, value.movement) && boundedInteger(value.quantity, 1, MAX_PURCHASE_VALUE) &&
      (value.batchId === undefined || (text(value.batchId) && value.itemId !== null && value.quantity === 1 &&
        value.tracking === 'Individual' && members(batchDepartures, value.movement))) &&
      typeof value.adjusted === 'boolean' && (value.tracking === undefined || members(['Individual', 'Group'], value.tracking))
    default: return false
  }
}

export function parseBackup(source: string, report?: (repairs: number) => void): Data {
  const data: unknown = JSON.parse(source)
  if (!object(data) || (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, schemaVersion].includes(Number(data.schemaVersion)) || typeof data.schemaVersion !== 'number')) throw new Error('Unsupported backup schema version.')
  const { categories, services, deletedDefaults, exportedAt, sportsCatalogApplied } = data
  const locations = data.locations
  if (locations !== undefined && (!Array.isArray(locations) || !locations.every(row => object(row) && text(row.id) && text(row.name)) ||
      !unique(locations.map(row => row.id)) || !unique(locations.map(row => row.name.trim().toLowerCase())))) {
    throw new Error('The backup contains invalid or duplicate locations.')
  }
  if (sportsCatalogApplied !== undefined && typeof sportsCatalogApplied !== 'boolean') throw new Error('Invalid catalog reconciliation state.')
  const prefs = object(data.prefs) ? {
    ...(data.schemaVersion < 9 ? { expandedSubcategories: [], showInactiveLivestock: false } : {}),
    ...data.prefs, page: data.prefs.page === 'Purchases' ? 'Transactions' : data.prefs.page,
  } : data.prefs
  const subcategories = data.schemaVersion >= 9 ? data.subcategories : []
  if (!Array.isArray(subcategories) || !subcategories.every((group): group is Subcategory =>
    object(group) && text(group.id) && text(group.parentId) && text(group.name) && integer(group.order))) {
    throw new Error('The backup contains invalid inventory subcategories.')
  }
  const planner = data.schemaVersion >= 10 ? data.planner : defaultPlanner()
  if (!validPlanner(planner, validDate)) throw new Error('The backup contains invalid Seasonal Planner records.')
  const livestockRecords = data.schemaVersion >= 8 ? data.livestockRecords : []
  if (!Array.isArray(livestockRecords) || !livestockRecords.every(validLivestockRecord)) throw new Error('The backup contains invalid livestock records.')
  const sales = data.schemaVersion >= 6 ? data.sales : []
  if (!Array.isArray(sales) || !sales.every(validSale)) throw new Error('The backup contains invalid sales.')
  const rawItems = data.schemaVersion < 8 && Array.isArray(data.items)
    ? data.items.map(item => {
      if (!object(item)) return item
      const typed = { ...itemTypeDefaults, ...(data.schemaVersion === 1 ? normalizePurchaseIntent(item) : item) }
      return { ...typed, livestock: item.livestock ?? (typed.type === 'Livestock' ? {
        ...livestockDefaults, tracking: item.quantity === 1 ? 'Individual' : 'Group',
      } : null) }
    }) : data.items
  let repairs = 0
  const items = Array.isArray(rawItems) ? rawItems.map(item => {
    if (!object(item) || item.subcategoryId == null || text(item.subcategoryId)) return item
    repairs++
    return { ...item, subcategoryId: null }
  }) : rawItems
  if (!Array.isArray(categories) || !categories.every(c => object(c) && text(c.id) && text(c.name) && integer(c.order) && typeof c.archived === 'boolean' && (c.livestockRoot === undefined || typeof c.livestockRoot === 'boolean')) ||
      !Array.isArray(items) || !items.every(validItem) || !Array.isArray(services) || !Array.isArray(deletedDefaults) ||
      !object(prefs) || !shape(prefs, defaultPrefs) || !iso(exportedAt)) throw new Error('The backup contains invalid or incomplete records.')
  const rawEvents = data.schemaVersion >= 3 ? data.events : []
  const events = data.schemaVersion === 3 && Array.isArray(rawEvents)
    ? rawEvents.map(event => validLegacyEvent(event) ? migrateEvent(event) : null) : rawEvents
  const rawPurchases = data.schemaVersion >= 3 ? data.purchases : []
  if (!Array.isArray(events) || !events.every(validEvent) || !Array.isArray(rawPurchases) ||
      !rawPurchases.every(data.schemaVersion < 5 ? validLegacyPurchase : validPurchase)) {
    throw new Error('The backup contains invalid calendar records.')
  }
  const documentedKeys = new Set(events.flatMap(event => event.exceptions.flatMap(exception =>
    exception.kind === 'complete' && exception.event.documentedTreatment ? [event.id + ':' + exception.index] : [])))
  for (const record of livestockRecords) {
    if (record.kind === 'health' && record.occurrenceKey && record.name.trim() && record.treatment !== 'Health observation') {
      documentedKeys.delete(record.occurrenceKey)
    }
  }
  if (documentedKeys.size) throw new Error('A completed Calendar treatment is missing its livestock health record.')
  const purchases = data.schemaVersion < 5 ? legacyLedger(items, categories, rawPurchases as LegacyPurchase[]) : rawPurchases as PurchaseTransaction[]
  const linkedServices = events.flatMap(event => event.exceptions.flatMap(exception =>
    exception.kind === 'complete' && exception.serviceId ? [exception] : []))
  const serviceById = new Map(services.filter(object).map(service => [service.id, service]))
  if (!unique(linkedServices.map(exception => exception.serviceId)) || !linkedServices.every(exception => {
    const service = serviceById.get(exception.serviceId)
    return service && service.date === exception.completedDate && service.itemId === exception.event.itemId
  })) throw new Error('A documented maintenance completion has an invalid service reference.')
  const categoryIds = new Set(categories.map(category => category.id))
  const validGroups = subcategories.filter(group => categoryIds.has(group.parentId))
  repairs += subcategories.length - validGroups.length
  const groups = new Map(validGroups.map(group => [group.id, group]))
  if (groups.size !== validGroups.length || !unique(validGroups.map(group => JSON.stringify([group.parentId, group.name.trim().toLowerCase()])))) {
    throw new Error('The backup contains duplicate subcategories.')
  }
  const repairedItems = items.map(item => {
    if (item.subcategoryId && groups.get(item.subcategoryId)?.parentId !== item.categoryId) {
      repairs++
      return { ...item, subcategoryId: null }
    }
    return item
  })
  const inventoryById = new Map(items.map(item => [item.id, item]))
  for (const item of items) {
    const groupIds = [item.collectionId, item.origin?.groupId, ...(item.groupTransfers ?? []).flatMap(row => [row.from, row.to])]
    for (const id of groupIds) if (id) {
      const parent = inventoryById.get(id)
      if (parent?.trackingMode !== 'Individual' || parent.type !== item.type) {
        throw new Error('The backup contains an invalid inventory unit relationship.')
      }
    }
    if (item.origin && item.type !== 'Livestock' && item.origin.kind !== 'Acquisition batch') {
      throw new Error('Equipment can only reference an acquisition batch.')
    }
    const transfers = item.groupTransfers
    if (transfers?.length && (transfers.at(-1)?.to !== (item.collectionId ?? null) ||
        transfers.some((row, index) => index > 0 && row.from !== transfers[index - 1].to))) {
      throw new Error('The backup contains inconsistent management group history.')
    }
  }
  if (!validAncestry(inventoryById, items)) throw new Error('The backup contains invalid livestock ancestry references.')
  if (items.some(item => item.locationId && !(locations as { id: string; name: string }[] | undefined)?.some(row => row.id === item.locationId && row.name === item.location))) {
    throw new Error('The backup contains an invalid location reference.')
  }
  const itemIds = new Set(items.map(item => item.id))
  const validLink = (id: unknown) => id === null || (string(id) && itemIds.has(id))
  const individualAnimal = (id: string) => {
    const animal = inventoryById.get(id)
    return animal?.type === 'Livestock' && animal.livestock?.tracking === 'Individual'
  }
  if (livestockRecords.some(record => record.kind === 'health' && record.recipients?.some(row => !individualAnimal(row.itemId))) ||
      sales.some(sale => sale.batch?.members.some(row => !individualAnimal(row.itemId)))) {
    throw new Error('Batch recipients must reference individual livestock records.')
  }
  if (!livestockRecords.every(record => validLink(record.itemId) && (record.kind !== 'breeding' || validLink(record.partnerId)) &&
      (record.kind !== 'health' || [...(record.additionalAnimals ?? []), ...(record.recipients ?? [])].every(link => validLink(link.itemId)))) ||
      !unique(livestockRecords.map(record => record.id)) || !events.every(event => validLink(event.itemId) && event.exceptions.every(exception => !('event' in exception) || !exception.event || validLink(exception.event.itemId))) || !purchases.every(p => validLink(p.itemId)) || !sales.every(s => validLink(s.itemId) && (s.batch?.members ?? []).every(member => validLink(member.itemId))) || !unique(sales.map(s => s.id)) ||
      !unique(events.map(event => event.id)) || !unique(purchases.map(p => p.id)) || categoryIds.size !== categories.length || itemIds.size !== items.length ||
      !items.every(item => categoryIds.has(item.categoryId)) ||
      !services.every(s => object(s) && text(s.id) && validLink(s.itemId) && (s.itemId !== null || text(s.equipmentName)) && validDate(s.date) && string(s.notes) && amount(s.cost) && amount(s.hours)) ||
      !unique(services.map(s => s.id)) || !unique(deletedDefaults) ||
      !deletedDefaults.every(id => string(id) && /^default-\d+-\d+-\d+$/.test(id) && !itemIds.has(id))) {
    throw new Error('The backup contains duplicate IDs or broken record references.')
  }
  if (!members(['Light', 'Dark', 'System'], prefs.appearance) || !members(pages, prefs.page) ||
      !members(sorts, prefs.sort) || !members(['All', ...priorities], prefs.priority) ||
      !Array.isArray(prefs.expanded) || !prefs.expanded.every(text) ||
      !Array.isArray(prefs.expandedSubcategories) || !prefs.expandedSubcategories.every(text) ||
      (prefs.lastBackup !== '' && !iso(prefs.lastBackup)) || !integer(prefs.reminder) || Number(prefs.reminder) > 3650) {
    throw new Error('The backup contains invalid preferences.')
  }
  report?.(repairs)
  return { ...(locations !== undefined && { locations }), ...(sportsCatalogApplied !== undefined && { sportsCatalogApplied }), planner: { ...planner, custom: planner.custom.map(task => task.itemId && !itemIds.has(task.itemId) ? { ...task, itemId: null } : task) }, items: synchronizePurchaseSummaries(repairedItems, purchases), categories, subcategories: validGroups, services, events, purchases, sales, livestockRecords, deletedDefaults, prefs } as Data
}

export function deletionConflicts(data: Pick<Data, 'items' | 'deletedDefaults'>) {
  const deleted = new Set(data.deletedDefaults)
  return data.items.filter(item => item.catalog && /^default-\d+-\d+-\d+$/.test(item.id) && deleted.has(item.id))
}

export function prepareDeletionRecovery(source: string) {
  const raw: unknown = JSON.parse(source)
  if (!object(raw) || !Array.isArray(raw.items) || !Array.isArray(raw.deletedDefaults)) return
  const ids = new Set(raw.deletedDefaults)
  const conflicts = raw.items.filter((item): item is { id: string; name: string; catalog: true } =>
    object(item) && item.catalog === true && typeof item.id === 'string' && /^default-\d+-\d+-\d+$/.test(item.id) &&
      text(item.name) && ids.has(item.id))
  if (!conflicts.length) return
  const conflictingIds = new Set<unknown>(conflicts.map(item => item.id))
  if (raw.deletedDefaults.filter(id => conflictingIds.has(id)).some((id, index, all) => all.indexOf(id) !== index)) return
  let repairs = 0
  const data = parseBackup(JSON.stringify({ ...raw, deletedDefaults: raw.deletedDefaults.filter(id => !conflictingIds.has(id)) }),
    count => { repairs = count })
  return { conflicts: conflicts.map(({ id, name }) => ({ id, name })), data, repairs }
}

export function validatedBackup(data: Data) {
  const source = JSON.stringify(backup(data), null, 2)
  try {
    const restored = parseBackup(source, repairs => {
      if (repairs) throw new Error('Invalid subcategory references.')
    })
    const original = new Map(data.items.map(item => [item.id, item]))
    if (restored.items.some(item => {
      const saved = original.get(item.id)
      return item.purchaseDate !== saved?.purchaseDate || item.purchasePrice !== saved?.purchasePrice
    }) || restored.planner.custom.some((task, index) => task.itemId !== data.planner.custom[index]?.itemId)) {
      throw new Error('Restoring this backup would change a stored association or purchase summary.')
    }
  }
  catch {
    throw new Error('This inventory could not be exported as a restorable backup. Open Settings for diagnostic export and recovery options.')
  }
  return source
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
  const fields = [...Object.keys(newItem('', 'fields', '')), 'trackingMode', 'collectionId', 'acquiredOn'] as (keyof Item)[]
  const names = new Map(data.categories.map(category => [category.id, category.name]))
  const groups = new Map(data.subcategories.map(group => [group.id, group.name]))
  const itemNames = new Map(data.items.map(item => [item.id, item.name]))
  return [['Category', 'Subcategory', 'Management group', 'Origin group', 'Origin type', ...fields], ...items.map(item =>
    [names.get(item.categoryId), groups.get(item.subcategoryId ?? ''), itemNames.get(item.collectionId ?? ''),
      itemNames.get(item.origin?.groupId ?? ''), item.origin?.kind,
      ...fields.map(field => field === 'livestock' ? item.livestock && JSON.stringify(item.livestock) : item[field])])]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
}
export function listText(items: Item[], data: Data, format?: 'purchases') {
  const names = new Map(data.categories.map(category => [category.id, category.name]))
  const balances = collectionBalances(data.items)
  if (format === 'purchases') return items.map(item => `[ ] ${item.name} — ${names.get(item.categoryId)} · ${item.priority} · ${unitsNeeded(item, currentQuantity(item, balances))} remaining`).join('\n')
  return items.map(item => `${item.status === 'Owned' ? '[x]' : '[ ]'} ${item.name} — ${names.get(item.categoryId)} · ${item.priority} · ${item.status}`).join('\n')
}

export function purchaseCsv(records: PurchaseTransaction[]) {
  const rows = [['Date', 'Equipment', 'Category', 'Quantity purchased', 'Unit price (USD)', 'Transaction total (USD)', 'Retailer', 'Notes'],
    ...records.map(record => [record.date, record.equipmentName, record.categoryName, record.quantity,
      record.price, decimalCents(actualCents(record)), record.retailer, record.notes])]
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function plannedCsv(items: Item[], data: Data) {
  const names = new Map(data.categories.map(category => [category.id, category.name]))
  const balances = collectionBalances(data.items)
  const rows = [['Equipment', 'Category', 'Priority', 'Quantity remaining', 'Estimated unit price (USD)', 'Estimated remaining total (USD)', 'Pinned'],
    ...items.map(item => [item.name, names.get(item.categoryId) ?? '', item.priority, unitsNeeded(item, currentQuantity(item, balances)), item.estimatedCost,
      decimalCents(plannedCents(item, currentQuantity(item, balances))), item.pinned])]
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function salesCsv(records: Sale[]) {
  const headings = ['Date', 'Item', 'Category', 'Item type', 'Quantity', 'Unit price', 'Total proceeds', 'Buyer', 'Notes', 'Adjusted inventory', 'Batch members', 'Reversed']
  const rows = records.map(record => [record.date, record.itemName, record.categoryName, record.itemType, record.quantity,
    record.price, decimalCents(saleCents(record)), record.buyer, record.notes, record.adjusted ? 'Yes' : 'No', record.batch?.members.map(member => member.name).join('; '), record.batch?.voided ? 'Yes' : 'No'])
  return [headings, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
}
