import { areas, classifications, periods, type Recommendation } from './model'
import { seasonalRows } from './guidanceRows'

const umn = 'https://extension.umn.edu/'
export const sources: Record<string, { label: string; url: string }> = {
  planting: { label: 'UMN Extension · Planting the vegetable garden', url: umn + 'garden-and-home/yard-and-garden/gardening-in-minnesota/planting-the-vegetable-garden' },
  garden: { label: 'UMN Extension · Upper Midwest garden care calendar', url: umn + 'garden-and-home/yard-and-garden/gardening-in-minnesota/upper-midwest-home-garden-care-calendar' },
  cover: { label: 'UMN Extension · Cover crop selection', url: umn + 'agriculture/specialty-crops/vegetable-farming/cover-crop-selection-for-vegetable-growers' },
  fall: { label: 'UMN Extension · Vegetables for fall harvest', url: umn + 'garden-and-home/yard-and-garden/gardening-in-minnesota/planting-vegetables-in-midsummer-for-fall-harvest' },
  trees: { label: 'UMN Extension · Protecting trees and shrubs in winter', url: umn + 'garden-and-home/yard-and-garden/lawns-and-landscapes-in-minnesota/protecting-trees-and-shrubs-in-winter' },
  apples: { label: 'UMN Extension · Growing apples in the home garden', url: umn + 'garden-and-home/yard-and-garden/gardening-in-minnesota/growing-apples' },
  prune: { label: 'UMN Extension · Pruning and training apple trees', url: umn + 'garden-and-home/yard-and-garden/gardening-in-minnesota/pruning-and-training-apple-trees' },
  pasture: { label: 'UMN Extension · Managing grazing livestock in wet weather', url: umn + 'agriculture/animals-and-livestock/beef/managing-grazing-livestock-during-wet-weather' },
  drought: { label: 'UMN Extension · Managing drought-stressed horse pastures', url: umn + 'agriculture/animals-and-livestock/horse/managing-drought-stressed-horse-pastures' },
  cold: { label: 'UMN Extension · Dairy cattle in cold weather', url: umn + 'agriculture/animals-and-livestock/dairy/dairy-news/managing-dairy-cattle-in-cold-weather' },
  coop: { label: 'UMN Extension · Caring for chickens in cold weather', url: umn + 'agriculture/animals-and-livestock/poultry/caring-for-chickens-in-cold-weather' },
  heat: { label: 'UMN Extension · Preventing heat stress in poultry', url: umn + 'agriculture/animals-and-livestock/poultry/preventing-heat-stress-in-poultry' },
  eggs: { label: 'UMN Extension · Raising chickens for eggs', url: umn + 'agriculture/animals-and-livestock/poultry/raising-chickens-for-eggs' },
  bees: { label: 'Penn State Extension · Seasonal honey bee management', url: 'https://extension.psu.edu/honey-bee-management-throughout-the-seasons' },
  machine: { label: 'Penn State Extension · Pre-operational tractor checks', url: 'https://extension.psu.edu/pre-operational-checks-for-tractors' },
  safety: { label: 'Penn State Extension · Spring farm safety preparations', url: 'https://extension.psu.edu/ag-safety-and-health-springtime-preparations' },
  native: { label: 'USDA NRCS · Pollinator habitat practices', url: 'https://www.nrcs.usda.gov/state-offices/pennsylvania/the-importance-of-pollinators' },
  store: { label: 'NCHFP · Storing home canned foods', url: 'https://nchfp.uga.edu/how/can/general-information/storing-home-canned-foods/' },
  freeze: { label: 'NCHFP · Freezing pointers', url: 'https://nchfp.uga.edu/how/freeze/freeze-general-information/freezing-pointers/' },
  recipes: { label: 'NCHFP · Using tested canning recipes', url: 'https://nchfp.uga.edu/newsflash/safe-home-canning-the-importance-of-using-tested-recipes' },
}
export const guidance: Recommendation[] = seasonalRows.flatMap((block, index) => block.trim().split('\n').map(row => {
  const [id, code, source, title, conditions, description, tags = ''] = row.split('|')
  const [activity, classification] = code.split(':').map(Number)
  return { id, title, description, conditions, tags: tags.split(',').filter(Boolean), period: periods[index],
    area: areas[activity], classification: classifications[classification], actionable: classification !== 2,
    source: source || undefined }
}))
