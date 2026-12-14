import { findBreed, type Breed } from './breeds'
import { answered, survey, type Answers } from './quiz'

export type Draft = {
  step: number
  answers: Answers
  intent?: Breed['id']
  editing?: boolean
}

const key = (owner?: number) => 'two-to:match:1:' + (owner ?? 'guest')
export const emptyDraft: Draft = { step: 0, answers: {} }

export function readDraft(owner?: number): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(owner)) ?? 'null')
    if (!saved?.answers || !Number.isInteger(saved.step)) return emptyDraft
    const answers: Answers = {}
    const form = survey(saved.answers)
    for (const q of form) {
      if (answered(q, saved.answers)) Object.assign(answers, { [q.id]: saved.answers[q.id] })
    }
    const firstMissing = form.findIndex((q) => !answered(q, answers))
    const step = Math.max(0, Math.min(saved.step, firstMissing < 0 ? form.length : firstMissing))
    return {
      step,
      answers,
      editing: firstMissing < 0 && step < form.length && saved.editing === true,
      intent: step === form.length ? findBreed(saved.intent)?.id : undefined,
    }
  } catch {
    return emptyDraft
  }
}

export function saveDraft(owner: number | undefined, draft: Draft) {
  try {
    sessionStorage.setItem(key(owner), JSON.stringify(draft))
  } catch {
    // The quiz also works when browser storage is disabled.
  }
}
