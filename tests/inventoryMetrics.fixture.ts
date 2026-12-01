import { livestockDefaults } from '../src/livestock'
import { initialData, newItem, type Item } from '../src/model'

export function reportedInventory() {
  const data = initialData()
  data.categories = data.categories.filter(category => category.id !== 'category-21')
  data.items = data.items.filter(item => item.categoryId !== 'category-21')
  data.subcategories = []
  const category = { id: 'livestock', name: 'Livestock', archived: false, order: data.categories.length }
  data.categories.push(category)
  data.prefs.expanded.push(category.id)
  const extra = Array.from({ length: 4 }, (_, i) => ({
    ...newItem(data.categories[0].id, 'supplies-' + i), name: 'Supply ' + i, type: 'Consumables & supplies' as const,
  }))
  data.items = [...data.items, ...extra].map((item, i) => ({
    ...item, status: i < 340 || item.type === 'Consumables & supplies' ? 'Owned' : i === 340 ? 'Needed' : 'Unreviewed',
  }))
  const animals = [
    ['Test flock', 'Chicken', 8],
    ['Test ewe', 'Sheep', 1],
    ['Test doe', 'Goat', 1],
    ['Test pigs', 'Pig', 2],
    ['Test hen', ' chicken ', 1],
    ['Former sheep', 'Sheep', 0],
    ['Future flock', 'Duck', 0],
  ] as const
  animals.forEach(([name, species, quantity], i) => {
    data.items.push({
      ...newItem(category.id, 'animal-' + i), name, quantity, type: 'Livestock',
      status: quantity > 0 ? 'Owned' : 'Unreviewed',
      livestock: { ...livestockDefaults, species, tracking: quantity > 1 ? 'Group' : 'Individual',
        lifeStatus: i === 5 ? 'Sold' : 'Active' },
    })
  })
  const excluded: Item = { ...newItem(data.categories[0].id, 'excluded'), name: 'Excluded item', status: 'Not Applicable' }
  data.items.push(excluded, { ...excluded, id: 'archived', name: 'Archived item', archived: true, status: 'Owned' })
  return data
}
