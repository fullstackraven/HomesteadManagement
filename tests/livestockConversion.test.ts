import { expect, it } from 'vitest'
import { livestockDefaults } from '../src/livestock'
import { previewLivestockConversion } from '../src/livestockConversion'
import { newItem, type Item } from '../src/model'

const group: Item = {
  ...newItem('livestock', 'synthetic-group'),
  name: 'Grow-out pigs',
  type: 'Livestock',
  status: 'Owned',
  quantity: 12,
  subcategoryId: 'pigs',
  location: 'Barn',
  livestock: { ...livestockDefaults, tracking: 'Group', species: 'Pig', breed: 'Kunekune', sex: 'Female', tag: 'group tag',
    birth: '2026-10-01', acquired: '2026-10-02' },
}

it('previews the known number of individuals without attributing group history or identity to them', () => {
  const members = previewLivestockConversion(group, ' Piglet ')
  expect(members).toHaveLength(12)
  expect(members.map(member => member.name)).toEqual(Array.from({ length: 12 }, (_, index) => 'Piglet ' + String(index + 1).padStart(2, '0')))
  expect(members.every(member => member.categoryId === 'livestock' && member.subcategoryId === 'pigs' && member.location === 'Barn')).toBe(true)
  expect(members[0].livestock).toEqual({ ...livestockDefaults, species: 'Pig', breed: 'Kunekune' })
  expect(group.quantity).toBe(12)
  expect(group.livestock?.tag).toBe('group tag')
})

it('rejects unknown, excessive, inactive and non-group stock', () => {
  for (const item of [
    { ...group, quantity: null },
    { ...group, quantity: 101 },
    { ...group, archived: true },
    { ...group, livestock: { ...livestockDefaults, species: 'Pig' } },
  ]) expect(() => previewLivestockConversion(item)).toThrow(/active livestock group/)
})
