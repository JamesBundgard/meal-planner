import { toChosen } from '../domain/chosenAmount'
import { daysBetween } from '../domain/dates'
import { freshnessOf, type Freshness, type HomeItem } from '../domain/home'
import { formatAmounts } from './formatAmounts'
import { formatDay } from './formatDates'
import type { IconName } from './icons'

export const homeAmount = ({ amounts }: HomeItem): string => formatAmounts(amounts.map(toChosen))

export interface HomeDate {
  icon: IconName
  /** Such as "Dec 12", or "Mar 2028" when it is far away. */
  text: string
  /** The same in full, with what it means. */
  label: string
  freshness: Freshness
}

/** The one date that an item shows: when it expires, or else when it was added. */
export function homeDate(item: HomeItem, today: string): HomeDate {
  const day = item.expires ?? item.added
  const isFar = Math.abs(daysBetween(today, day)) > 300
  const freshness = freshnessOf(item, today)
  const full = formatDay(day, { month: 'long', day: 'numeric', year: 'numeric' })
  return {
    icon: item.expires ? 'expires' : 'added',
    text: formatDay(day, isFar ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' }),
    label: `${!item.expires ? 'Added' : freshness === 'expired' ? 'Expired' : 'Expires'} ${full}`,
    freshness,
  }
}
