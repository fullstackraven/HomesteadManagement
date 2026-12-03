import { useCallback, useRef } from 'react'

const drafts = new Set<() => string | undefined>()
let intentionalReload = false

export const draftSnapshot = () => JSON.stringify([...drafts].map(read => read()).filter(Boolean))
export const protectUnload = () => !intentionalReload && hasUnsavedChanges()
export function reloadWithConsent() {
  intentionalReload = true
  location.reload()
}

export function hasUnsavedChanges() {
  return [...drafts].some(read => read())
}

export function allowDiscard() {
  const states = [...drafts].map(read => read())
  if (states.includes('saving')) {
    window.alert('A save is in progress. Wait for it to finish before leaving.')
    return false
  }
  return !states.some(Boolean) || window.confirm('Discard unsaved changes? Your changes have not been saved.')
}

export function useFormDraft(extra?: string, saving = false, dirty?: boolean) {
  const registration = useRef<{ read: () => string | undefined; commit: () => void }>(null)
  const current = useRef({ extra, saving, dirty })
  current.current = { extra, saving, dirty }
  const form = useCallback((element: HTMLFormElement | null) => {
    if (registration.current) drafts.delete(registration.current.read)
    registration.current = null
    if (!element) return
    const signature = () => {
      const controls = Array.from(element.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input:not([type=search]):not([type=file]), textarea, select',
      ))
      return JSON.stringify([current.current.extra, controls.map(control =>
        control instanceof HTMLInputElement && (control.type === 'checkbox' || control.type === 'radio')
          ? control.checked : control.value)])
    }
    let baseline = signature()
    let committed = false
    const read = () => {
      if (!element.isConnected) return undefined
      if (!current.current.saving) committed = false
      if (current.current.saving && !committed) return 'saving'
      const value = signature()
      return (current.current.dirty ?? (value !== baseline)) ? value : undefined
    }
    registration.current = { read, commit: () => { baseline = signature(); committed = true } }
    drafts.add(read)
  }, [])
  return { form, commit: () => registration.current?.commit() }
}
