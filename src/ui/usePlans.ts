import { useRouter } from 'vue-router'
import { applyPlan, mealsReplacedBy } from '../data/plans'
import { weekFrom } from '../domain/dates'
import { titleOf } from '../domain/meal'
import type { Plan } from '../domain/plan'
import { pickRandom } from '../domain/random'
import { ask } from './ask'
import { say } from './message'
import { returnTo } from './navigation'
import { act } from './useAction'

/** Filling a week from a plan, for every page that offers it. */
export function usePlans(): {
  fillWeek: (plan: Plan, week: string) => Promise<unknown>
  fillWeekAtRandom: (plans: Plan[], week: string) => Promise<unknown>
} {
  const router = useRouter()
  let isPicking = false

  /** Asks before it replaces meals, and then shows the week. `isPicked` is for a plan that people did not choose, so it says which one. */
  const fill = (plan: Plan, week: string, isPicked = false) =>
    act(async () => {
      const replaced = await mealsReplacedBy(plan, week)
      const question = isPicked ? `Use “${plan.name}” and replace these meals of the week?` : 'Replace these meals of the week?'
      if (replaced.length && !(await ask(`${question} ${replaced.map(titleOf).join(', ')}`, 'Replace'))) return
      await applyPlan(plan, week)
      if (isPicked) say(`Used the plan “${plan.name}”.`)
      returnTo(router, { path: '/week', query: { week } }, ({ path, query }) => path === '/week' && weekFrom(query.week) === week)
    })

  return {
    fillWeek: (plan, week) => fill(plan, week),
    /** Fills the week from one of these plans, each as likely as the others. */
    fillWeekAtRandom: async (plans, week) => {
      const plan = pickRandom(plans)
      // A second tap would pick another plan while the first one is on its way.
      if (!plan || isPicking) return
      isPicking = true
      await fill(plan, week, true)
      isPicking = false
    },
  }
}
