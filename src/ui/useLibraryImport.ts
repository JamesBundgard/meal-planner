import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { importLibrary } from '../data/importLibrary'
import type { HomeConflict, HomeDecision } from '../domain/homeImport'
import { parseLibrary } from '../domain/libraryFile'
import type { ImportResult } from '../domain/planImport'
import type { Conflicts, Decision } from '../domain/recipeImport'
import type { WeekConflict, WeekDecision } from '../domain/weekImport'
import { formatWeek } from './formatDates'
import { messageFor } from './useAction'
import { count } from './words'

/** What came of a file. */
export interface Outcome {
  file: string
  error?: string
  lines: string[]
  /** New names of recipes. */
  renamed: string[]
}

/** A file that waits for a decision, because it would replace something. No decision cancels the import. */
export interface Question<About, Decision> {
  file: string
  about: About
  answer: (decision?: Decision) => void
}

function summarize(result: ImportResult): string[] {
  const { added, overwritten, collectionsAdded, recipesAdded, recipesUpdated, unchanged, weeksAdded, weeksReplaced, weeksKept, itemsAdded, homeAdded, homeReplaced, homeKept } = result
  const changed = added.length || overwritten.length || collectionsAdded.length || recipesAdded || recipesUpdated || weeksAdded.length || weeksReplaced.length || itemsAdded || homeAdded || homeReplaced.length
  const kept = [...result.kept, ...weeksKept.map((start) => `week ${formatWeek(start)}`), ...homeKept.map((name) => `${name} at home`)]
  return [
    collectionsAdded.length && `Added ${collectionsAdded.length === 1 ? 'the collection' : `${collectionsAdded.length} collections`} ${collectionsAdded.join(', ')}.`,
    added.length && `Added ${count(added.length, 'plan')}: ${added.join(', ')}.`,
    overwritten.length && `Overwrote ${count(overwritten.length, 'plan')}: ${overwritten.join(', ')}.`,
    recipesAdded && `Added ${count(recipesAdded, 'recipe')}.`,
    recipesUpdated && `Updated ${count(recipesUpdated, 'recipe')}.`,
    weeksAdded.length && `Added ${count(weeksAdded.length, 'week')}: ${weeksAdded.map(formatWeek).join(', ')}.`,
    weeksReplaced.length && `Replaced ${count(weeksReplaced.length, 'week')}: ${weeksReplaced.map(formatWeek).join(', ')}.`,
    itemsAdded && `Added ${count(itemsAdded, 'typed shopping item')}.`,
    homeAdded && `Added ${count(homeAdded, 'item')} at home.`,
    homeReplaced.length && `Replaced ${count(homeReplaced.length, 'item')} at home: ${homeReplaced.join(', ')}.`,
    kept.length && `Kept yours: ${kept.join(', ')}.`,
    !changed && !kept.length && 'Nothing changed. Everything in this file was already here.',
    (changed || kept.length) && unchanged && 'Everything else was already here and did not change.',
  ].filter((line) => typeof line === 'string')
}

/** Shows a question and waits for the answer. */
const wait = <T, D>(target: ShallowRef<Question<T, D> | undefined>, file: string, about: T) =>
  new Promise<D | undefined>((resolve) => {
    target.value = {
      file,
      about,
      answer(decision) {
        target.value = undefined
        resolve(decision)
      },
    }
  })

export interface LibraryImport {
  busy: Ref<boolean>
  outcomes: Ref<Outcome[]>
  question: ShallowRef<Question<Conflicts, Decision> | undefined>
  /** It comes after the other one, because people may want new recipes and still keep their week. */
  weekQuestion: ShallowRef<Question<WeekConflict[], WeekDecision> | undefined>
  /** The last one, about the food at home. */
  homeQuestion: ShallowRef<Question<HomeConflict[], HomeDecision> | undefined>
  /** Imports files one after another. Says whether all of them were imported. */
  load: (files: { name: string; text: () => Promise<string> }[]) => Promise<boolean>
}

/** Imports library files, with the questions that they raise. */
export function useLibraryImport(): LibraryImport {
  const busy = ref(false)
  const outcomes = ref<Outcome[]>([])
  const question = shallowRef<Question<Conflicts, Decision>>()
  const weekQuestion = shallowRef<Question<WeekConflict[], WeekDecision>>()
  const homeQuestion = shallowRef<Question<HomeConflict[], HomeDecision>>()

  async function importText(name: string, text: () => Promise<string>): Promise<Omit<Outcome, 'file'> & { imported?: boolean }> {
    try {
      const library = parseLibrary(await text())
      let decision: Decision | undefined
      let weekDecision: WeekDecision | undefined
      let homeDecision: HomeDecision | undefined
      let result = await importLibrary(library)
      while (!('added' in result)) {
        let answer: unknown
        if ('conflicts' in result) answer = decision = await wait(question, name, result.conflicts)
        else if ('weekConflicts' in result) answer = weekDecision = await wait(weekQuestion, name, result.weekConflicts)
        else answer = homeDecision = await wait(homeQuestion, name, result.homeConflicts)
        if (!answer) return { lines: ['Canceled. Nothing was imported.'], renamed: [] }
        result = await importLibrary(library, { decision, weekDecision, homeDecision })
      }
      return { imported: true, lines: summarize(result), renamed: result.renamed }
    } catch (cause) {
      const message = messageFor(cause, 'The file could not be saved. Check that this device has free space, then try again.')
      return { error: `Nothing was imported. ${message}`, lines: [], renamed: [] }
    }
  }

  async function load(files: { name: string; text: () => Promise<string> }[]): Promise<boolean> {
    busy.value = true
    outcomes.value = []
    let all = true
    // One after another, because a file can hold something that the next one replaces.
    for (const file of files) {
      const { imported = false, ...outcome } = await importText(file.name, () => file.text())
      outcomes.value.push({ file: file.name, ...outcome })
      all &&= imported
    }
    busy.value = false
    return all
  }

  return { busy, outcomes, question, weekQuestion, homeQuestion, load }
}
