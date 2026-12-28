// Asking the user something (yes/no, or a short text) through the app's own dialog instead of
// the browser's confirm()/prompt(), which look foreign, block the page and can't be styled.

export interface Question {
  title: string
  message?: string
  /** Set for a text question: the label of the input and its start value. */
  input?: { label: string; value: string; password?: boolean }
  confirmLabel: string
  /** Red confirm button for things that delete. */
  danger?: boolean
  answer: (value: string | boolean | null) => void
}

export const asking = $state<{ current: Question | null }>({ current: null })

function ask(q: Omit<Question, 'answer'>): Promise<string | boolean | null> {
  // A new question replaces an open one; the old one counts as cancelled.
  asking.current?.answer(null)
  return new Promise((resolve) => {
    asking.current = {
      ...q,
      answer: (value) => {
        asking.current = null
        resolve(value)
      },
    }
  })
}

/** Resolves true when confirmed, false when cancelled. */
export const confirmDialog = async (q: Omit<Question, 'answer' | 'input'>): Promise<boolean> => (await ask(q)) === true

/** Resolves the trimmed text (a password as typed), or null when cancelled or empty. */
export async function promptDialog(q: Omit<Question, 'answer' | 'input'> & { label: string; value?: string; password?: boolean }): Promise<string | null> {
  const { label, value = '', password, ...rest } = q
  const answer = await ask({ ...rest, input: { label, value, password } })
  if (password) return typeof answer === 'string' && answer ? answer : null
  return typeof answer === 'string' && answer.trim() ? answer.trim() : null
}
