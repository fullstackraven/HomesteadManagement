import type { Category, Item, Subcategory } from './model'

export const sportsCategoryId = 'category-21'
export const sportsCategoryName = 'Hunting, Fishing & Shooting Sports'

// Group keys and item positions are persistent catalog identifiers. Append to a list.
export const sportsManifest = [
  ['fishing', 'Fishing Equipment', 'Freshwater spinning rods; Spinning reels; Baitcasting rods; Baitcasting reels; Ultralight fishing rod and reel; Spare fishing line; Fishing hooks; Sinkers and weights; Bobbers and floats; Artificial lures; Soft plastic baits; Jig heads; Swivels and snaps; Fishing leaders; Tackle box; Landing net; Fish stringer; Fishing pliers; Hook removal tool; Fishing line cutters; Fish measuring board; Digital fish scale; Fillet knife; Bait bucket; Fishing rod storage rack; Fishing waders; Wading boots; Polarized sunglasses; Fishing vest'],
  ['hunting', 'Game Hunting Equipment', 'Hunting rifles; Hunting shotguns; Hunting ammunition; Rifle scopes; Rifle slings; Binoculars; Rangefinder; Hunting backpack; Hunting binocular harness; Hunting camouflage clothing; Insulated hunting clothing; Blaze orange vest; Blaze orange hat; Insulated hunting boots; Waterproof hunting boots; Hunting gloves; Hunting face covering; Deer stands; Ladder stands; Ground blinds; Tree stand safety harness; Tree stand safety lifelines; Trail camera memory cards; Wildlife feeders; Game calls; Hunting decoys; Scent-control supplies; Game retrieval sled; Game transport cart; Hand warmers; Hunting seat cushion; Hunting gear storage bins'],
  ['archery', 'Archery Equipment', 'Recurve bow; Compound bow; Spare bow limbs; Spare bowstrings; Bow stringer; Bowstring wax; Hunting arrows; Practice arrows; Broadheads; Field points; Replacement arrow nocks; Replacement arrow inserts; Replacement arrow fletching; Arrow quiver; Arrow storage case; Bow storage case; Archery arm guard; Archery finger tab; Archery shooting glove; Archery release aid; Archery bow stand; Archery target block; 3D archery targets; Broadhead-rated target; Archery target backstop; Arrow puller; Fletching jig; Arrow maintenance supplies; Bow maintenance tool kit; Bow square; Bow draw weight scale'],
  ['range', 'Shooting Range Equipment', 'Recreational firearms; Target ammunition; Air rifle; Air rifle pellets; Firearm transport cases; Range bag; Electronic hearing protection; Disposable earplugs; Paper shooting targets; Steel shooting targets; Target stands; Target mounting hardware; Target stapler; Replacement target backers; Shooting rest; Shooting sandbags; Shooting bipod; Shooting mat; Spotting scope; Spotting scope tripod; Chamber safety flags; Brass collection container'],
  ['storage', 'Firearm Maintenance & Secure Storage', 'Firearm safe; Lockable ammunition storage; Firearm safety locks; Safe dehumidifier; Moisture-absorbing desiccant; Universal firearm cleaning kit; Bore cleaning rods; Bore cleaning brushes; Bore snakes; Cleaning patches; Firearm cleaning solvent; Firearm lubricating oil; Cleaning mat; Nylon cleaning brushes; Precision screwdriver set; Torque screwdriver; Firearm maintenance stand; Rust-prevention cloths; Firearm inventory and serial number records'],
  ['processing', 'Game Processing & Meat Handling', 'Field dressing knife; Skinning knife; Game shears; Game bags; Hanging game scale'],
  ['outdoors', 'Outdoor Safety, Navigation & Accessories', 'Compass; Waterproof equipment bags; Emergency survival blanket; Emergency whistle; Sunscreen; Personal flotation devices; Multipurpose outdoor knife; Multitool'],
] as const

const essential = new Set(['Blaze orange vest', 'Blaze orange hat', 'Tree stand safety harness', 'Tree stand safety lifelines',
  'Electronic hearing protection', 'Disposable earplugs', 'Chamber safety flags', 'Firearm safe', 'Lockable ammunition storage',
  'Firearm safety locks', 'Personal flotation devices'])
const recommended = new Set(['Freshwater spinning rods', 'Spinning reels', 'Spare fishing line', 'Fishing hooks', 'Sinkers and weights',
  'Bobbers and floats', 'Artificial lures', 'Fishing leaders', 'Tackle box', 'Landing net', 'Fishing pliers', 'Hook removal tool',
  'Fishing line cutters', 'Fillet knife', 'Fishing waders', 'Wading boots', 'Hunting rifles', 'Hunting shotguns',
  'Hunting ammunition', 'Binoculars', 'Waterproof hunting boots', 'Recurve bow', 'Compound bow', 'Hunting arrows',
  'Practice arrows', 'Archery arm guard', 'Archery target block', 'Archery target backstop', 'Target ammunition',
  'Firearm transport cases', 'Paper shooting targets', 'Universal firearm cleaning kit', 'Firearm inventory and serial number records',
  'Field dressing knife', 'Skinning knife', 'Game bags', 'Compass', 'Emergency survival blanket', 'Emergency whistle', 'Sunscreen'])
const consumable = new Set(['Spare fishing line', 'Fishing hooks', 'Sinkers and weights', 'Bobbers and floats', 'Artificial lures',
  'Soft plastic baits', 'Jig heads', 'Swivels and snaps', 'Fishing leaders', 'Hunting ammunition', 'Scent-control supplies',
  'Hand warmers', 'Bowstring wax', 'Broadheads', 'Field points', 'Replacement arrow nocks', 'Replacement arrow inserts',
  'Replacement arrow fletching', 'Arrow maintenance supplies', 'Target ammunition', 'Air rifle pellets', 'Disposable earplugs',
  'Paper shooting targets', 'Replacement target backers', 'Moisture-absorbing desiccant', 'Cleaning patches',
  'Firearm cleaning solvent', 'Firearm lubricating oil', 'Rust-prevention cloths', 'Sunscreen'])

function normalName(name: string) {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').map(word => word.replace(/(?:knives|bushes|brushes|cases|boxes|batteries|pellets|reels|rifles|shotguns|locks|earplugs|waders|pliers|sunglasses|s)$/g, ending =>
      ({ knives: 'knife', bushes: 'bush', brushes: 'brush', cases: 'case', boxes: 'box', batteries: 'battery',
        pellets: 'pellet', reels: 'reel', rifles: 'rifle', shotguns: 'shotgun', locks: 'lock', earplugs: 'earplug',
        waders: 'wader', pliers: 'pliers', sunglasses: 'sunglasses', s: '' })[ending] ?? ending))
    .join(' ')
}

const aliases: Record<string, string[]> = {
  'Personal flotation devices': ['PFD', 'PFDs', 'Life jacket', 'Life vest'],
  'Spare fishing line': ['Fishing line'],
  'Firearm safe': ['Gun safe'],
  'Firearm transport cases': ['Gun transport case'],
  'Emergency survival blanket': ['Emergency blanket', 'Space blanket'],
  'Firearm safety locks': ['Gun safety lock'],
  'Sunscreen': ['Sunblock'],
}

export function sportsAdditions(
  state: { categories: Category[]; subcategories: Subcategory[]; items: Item[]; deletedDefaults: string[] },
  makeItem: (categoryId: string, id: string) => Item,
) {
  const knownParent = state.categories.find(category => category.id === sportsCategoryId) ??
    state.categories.find(category => normalName(category.name) === normalName(sportsCategoryName))
  if (knownParent?.archived) return { categories: [], subcategories: [], items: [] }
  const category = knownParent ?? { id: sportsCategoryId, name: sportsCategoryName, archived: false,
    order: Math.max(-1, ...state.categories.map(value => value.order)) + 1 }
  const children = state.subcategories.filter(group => group.parentId === category.id)
  const occupied = new Set(state.items.map(item => item.id))
  const names = new Set(state.items.map(item => normalName(item.name)))
  const deleted = new Set(state.deletedDefaults)
  let order = Math.max(-1, ...children.map(group => group.order)) + 1
  const subcategories: Subcategory[] = []
  const items: Item[] = []
  sportsManifest.forEach(([key, groupName, entries], groupIndex) => {
    const groupId = 'default-sports-' + key
    const existing = children.find(group => group.id === groupId || normalName(group.name) === normalName(groupName))
    const group = existing ?? { id: groupId, name: groupName, parentId: category.id, order: order++ }
    if (!existing) subcategories.push(group)
    entries.split('; ').forEach((name, index) => {
      const id = `default-21-${groupIndex + 1}-${index + 1}`
      if (occupied.has(id) || deleted.has(id) || [name, ...(aliases[name] ?? [])].some(candidate => names.has(normalName(candidate)))) return
      items.push({ ...makeItem(category.id, id), name, subcategoryId: group.id, catalog: true,
        priority: essential.has(name) ? 'Essential' : recommended.has(name) ? 'Recommended' : 'Future',
        type: consumable.has(name) ? 'Consumables & supplies' : 'Equipment & assets' })
    })
  })
  return { categories: knownParent ? [] : [category], subcategories, items }
}
