import type { EventType } from '../model'

export const periods = ['Early Winter', 'Midwinter', 'Late Winter', 'Early Spring', 'Mid-Spring', 'Late Spring',
  'Early Summer', 'Midsummer', 'Late Summer', 'Early Fall', 'Mid-Fall', 'Late Fall'] as const
export type Period = typeof periods[number]
export const areas = ['Garden', 'Orchard & Fruit', 'Pasture & Fields', 'Barn & Livestock', 'Poultry & Coop',
  'Beekeeping', 'Tools & Equipment', 'Woods & Trails', 'Wildlife & Habitat', 'Home & Property',
  'Harvest & Preservation', 'Planning & Preparation'] as const
export type Area = typeof areas[number]
export const classifications = ['Seasonal priorities', 'Seasonal chores', 'Tips & planning'] as const
export const profiles = { 'Mid-Atlantic': ['04-25','10-20'], Northeast: ['05-15','10-05'], Midwest: ['05-10','10-10'],
  Southeast: ['03-25','11-10'], 'Great Plains': ['05-05','10-05'], Southwest: ['04-01','11-05'],
  'Pacific Northwest': ['04-15','10-25'], 'Other / Custom': ['05-01','10-15'] } as const
export type SeasonalPreferences = { region: keyof typeof profiles; spring: string; fall: string; automatic: boolean; period: Period; enabled: Area[] }
export type Recommendation = { id: string; title: string; period: Period; area: Area; classification: typeof classifications[number];
  description: string; conditions: string; tags: string[]; actionable: boolean; source?: string; itemId?: string | null;
  year?: number; archived?: boolean }
export type AnnualState = { id: string; year: number; status: 'Completed' | 'Skipped'; date: string }
export type PlannerData = { preferences: SeasonalPreferences; custom: Recommendation[]; history: AnnualState[];
  hidden: string[]; notes: Record<string, string>; libraryVersion: number }
export const libraryVersion = 1
export const defaultPlanner = (): PlannerData => ({
  preferences: { region: 'Mid-Atlantic', spring: '', fall: '', automatic: true, period: 'Early Winter', enabled: [...areas] },
  custom: [], history: [], hidden: [], notes: {}, libraryVersion,
})
export const seasonalEventType = (area: Area): EventType => area === 'Barn & Livestock' || area === 'Poultry & Coop'
  ? 'Livestock care' : 'Other'
export const seasonDescriptions = [
  'Prepare for freezing conditions and check winter infrastructure.', 'Review supplies, maintain tools, and plan for spring.',
  'Check dormant plants and prepare for thaw and the growing season.', 'Watch soil readiness, bud development, and drainage.',
  'Manage frost risk and watch for rapid pasture and garden growth.', 'Establish warm-season crops and prepare for summer conditions.',
  'Track moisture, forage maturity, and early harvests.', 'Manage heat, water demand, and peak harvests.',
  'Prepare fall crops, winter feed, and late harvests.', 'Bring in harvests and establish fall soil cover.',
  'Protect soil and prepare buildings and livestock for winter.', 'Finish freeze preparation and review the season.',
]
export function seasonIndex(period: Period) { return periods.indexOf(period) }
