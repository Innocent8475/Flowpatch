import { reactive } from 'vue'

export interface PromptField { key: string; label: string; value?: string; required?: boolean; options?: { value: string; label: string }[] }
interface Dialog {
  title: string
  message?: string
  fields: PromptField[]
  confirm: string
  danger?: boolean
  resolve: (values: Record<string, string> | null) => void
}

export const ui = reactive({
  dialog: null as Dialog | null,
  toasts: [] as { id: number; text: string; error: boolean }[],
})

let toastId = 0
export function toast(text: string, error = false) {
  const id = ++toastId
  ui.toasts.push({ id, text, error })
  setTimeout(() => { ui.toasts = ui.toasts.filter(t => t.id !== id) }, error ? 6000 : 3000)
}

export function prompt(title: string, fields: PromptField[], confirm = 'Save'): Promise<Record<string, string> | null> {
  return new Promise(resolve => { ui.dialog = { title, fields, confirm, resolve } })
}

export const preferences = { confirmDelete: true }

export function confirmAction(title: string, message: string, confirm = 'Delete', always = false): Promise<boolean> {
  if (!preferences.confirmDelete && !always) return Promise.resolve(true)
  return new Promise(resolve => {
    ui.dialog = { title, message, fields: [], confirm, danger: true, resolve: v => resolve(v !== null) }
  })
}

/** Runs an action and shows its error instead of failing silently. */
export async function attempt(action: () => unknown) {
  try { await action() } catch (e) { toast((e as Error).message, true) }
}
