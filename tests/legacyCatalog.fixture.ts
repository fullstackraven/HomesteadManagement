import { initialData } from '../src/model'
import { sportsCategoryId } from '../src/sportsCatalog'

export function legacyCatalogFixture() {
  const { sportsCatalogApplied: _applied, ...data } = initialData()
  return {
    ...data, items: data.items.filter(item => item.categoryId !== sportsCategoryId),
    categories: data.categories.filter(category => category.id !== sportsCategoryId), subcategories: [],
  }
}
