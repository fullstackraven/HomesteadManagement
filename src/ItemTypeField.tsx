import { itemTypes, type ItemType } from './model'
import { Field } from './ui'

export function ItemTypeField({ value, change, equipmentOnly = false }: { equipmentOnly?: boolean; value: ItemType; change: (type: ItemType) => void }) {
  return <Field label="Item type"><select value={value} onChange={event => change(event.target.value as ItemType)}>
    {itemTypes.filter(type => !equipmentOnly || type !== 'Livestock').map(type => <option key={type}>{type}</option>)}
  </select></Field>
}
