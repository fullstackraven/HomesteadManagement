import { draftSnapshot, reloadWithConsent } from './unsaved'
import { useEffect, useRef, useState } from 'react'

export function useOffline(reportError: () => void) {
  const [updateReady, setUpdateReady] = useState(false)
  const [offlineReady, setOfflineReady] = useState(false)
  const registration = useRef<ServiceWorkerRegistration | null>(null)
  const requestedReload = useRef<string>(undefined)
  const error = useRef(reportError)
  error.current = reportError

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const workers = navigator.serviceWorker
    let active = true
    let controller = workers.controller
    let removeRegistrationListeners: (() => void) | undefined
    function onControlChange() {
      if (requestedReload.current !== undefined) {
        const consent = requestedReload.current
        requestedReload.current = undefined
        if (draftSnapshot() === consent) { reloadWithConsent(); return }
      }
      if (controller && controller !== workers.controller) setUpdateReady(true)
      controller = workers.controller
      if (controller) setOfflineReady(true)
    }
    workers.addEventListener('controllerchange', onControlChange)
    void workers.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL }).then(value => {
      if (!active) return
      registration.current = value
      if (value.waiting) setUpdateReady(true)
      if (workers.controller) setOfflineReady(true)
      let removeWorkerListener: (() => void) | undefined
      function trackInstall() {
        const installing = value.installing
        removeWorkerListener?.()
        if (!installing) return
        const stateChanged = () => {
          if (installing.state === 'installed' && workers.controller) setUpdateReady(true)
        }
        installing.addEventListener('statechange', stateChanged)
        removeWorkerListener = () => installing.removeEventListener('statechange', stateChanged)
      }
      value.addEventListener('updatefound', trackInstall)
      trackInstall()
      removeRegistrationListeners = () => {
        value.removeEventListener('updatefound', trackInstall)
        removeWorkerListener?.()
      }
    }).catch(() => { if (active) error.current() })
    return () => {
      active = false
      workers.removeEventListener('controllerchange', onControlChange)
      removeRegistrationListeners?.()
    }
  }, [])

  function applyUpdate() {
    const waiting = registration.current?.waiting
    if (!waiting) { reloadWithConsent(); return }
    requestedReload.current = draftSnapshot()
    waiting.postMessage({ type: 'SKIP_WAITING' })
  }
  return { updateReady, offlineReady, applyUpdate }
}
