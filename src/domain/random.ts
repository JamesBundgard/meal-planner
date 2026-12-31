/** One of a list, each as likely as the others. Undefined when it is empty. `random` gives a number from 0 up to 1. */
export const pickRandom = <T>(list: readonly T[], random: () => number = Math.random): T | undefined => list[Math.floor(random() * list.length)]
