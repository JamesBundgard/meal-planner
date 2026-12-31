import type { RouteLocationNormalized, RouteLocationRaw, Router } from 'vue-router'

const previousOf = (router: Router) => {
  const { back } = router.options.history.state
  return typeof back === 'string' ? router.resolve(back) : undefined
}

/** Goes to where people came from. `parent` is for a page that was opened by its address. */
export function goBack(router: Router, parent: RouteLocationRaw): void {
  if (previousOf(router)) router.back()
  else router.replace(parent)
}

/**
 * Leaves a page that is done, so that it does not stay in the history. It goes back when the page before is the wanted
 * one, which also keeps the place there.
 */
export function returnTo(router: Router, to: RouteLocationRaw, isIt?: (previous: Pick<RouteLocationNormalized, 'path' | 'query'>) => boolean): void {
  const previous = previousOf(router)
  const { path } = router.resolve(to)
  if (previous && (isIt?.(previous) ?? previous.path === path)) router.back()
  else router.replace(to)
}
