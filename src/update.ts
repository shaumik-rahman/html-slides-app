import { useEffect, useState } from 'react'

let registered: Promise<ServiceWorkerRegistration> | undefined

/** Keep a copy of the app on this computer, so it opens without the internet. */
export function keepOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  registered = navigator.serviceWorker.register('/sw.js')
  registered.catch(() => {}) // private windows may refuse; the app still works online
}

/** A function that loads the new version, once one has been fetched. */
export function useUpdate(): (() => void) | undefined {
  const [waiting, setWaiting] = useState<ServiceWorker>()
  useEffect(() => {
    let gone = false
    registered?.then((r) => {
      const look = () => { if (!gone && r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting) }
      look()
      r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look))
    }, () => {})
    return () => { gone = true }
  }, [])
  if (!waiting) return undefined
  return () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    waiting.postMessage('use now')
  }
}
