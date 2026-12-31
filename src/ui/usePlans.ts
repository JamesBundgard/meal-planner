import { useRouter } from 'vue-router'
import { applyPlan, mealsReplacedBy } from '../data/plans'
import { weekFrom } from '../domain/dates'
import { titleOf } from '../domain/meal'
import type { Plan } from '../domain/plan'
import { ask } from './ask'
import { returnTo } from './navigation'
import { act } from './useAction'

/** Filling a week from a plan, for every page that offers it. */
export function usePlans(): { fillWeek: (plan: Plan, week: string) => Promise<unknown> } {
  const router = useRouter()
  return {
    /** Asks before it replaces meals, and then shows the week. */
    fillWeek: (plan, week) =>
      act(async () => {
        const replaced = await mealsReplacedBy(plan, week)
        if (replaced.length && !(await ask(`Replace these meals of the week? ${replaced.map(titleOf).join(', ')}`, 'Replace'))) return
        await applyPlan(plan, week)
        returnTo(router, { path: '/week', query: { week } }, ({ path, query }) => path === '/week' && weekFrom(query.week) === week)
      }),
  }
}
