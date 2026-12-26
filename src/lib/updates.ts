import { useEffect, useState } from 'react'
import { isAwayAtGoogle } from '../storage/firebase.ts'

/** What a reload would interrupt or lose. Add to this if the app gets more of it. */
const BUSY = [
  'dialog[open]', // a task, or the sidebar where it slides over the page
  '.menu:popover-open',
  '.composer:focus-within',
  '.composer-title:not(:placeholder-shown)', // typed, but not added yet
  '.name-box', // naming a calendar
  '.note textarea:focus',
  '.notice', // it may offer Undo
  '[data-dragging]',
  '.google:disabled', // signing in, in a second window
].join()

const KEPT = 'on-task:kept'
const saved = sessionStorage.getItem(KEPT)
sessionStorage.removeItem(KEPT)
const before: Record<string, unknown> = JSON.parse(saved ?? '{}')
const current: Record<string, unknown> = {}

/**
 * Shows a new version of the app without you having to do anything.
 *
 * The app opens from a copy on your device, so at first you see the version you had
 * last time. A new one downloads in the background, which takes a few seconds. This
 * then reloads the page, once you've left the app alone for a moment.
 */
export function reloadForUpdates() {
  const { serviceWorker } = navigator
  if (!serviceWorker) return

  let lastUsed = -Infinity
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    addEventListener(event, () => (lastUsed = performance.now()), { capture: true, passive: true })
  }

  function reloadWhenFree() {
    // Until the new copy is ready, Safari would load the page from the internet instead.
    const isReady = serviceWorker.controller?.state === 'activated'
    const justUsed = performance.now() - lastUsed < 3000
    if (!isReady || justUsed || document.querySelector(BUSY) || isAwayAtGoogle()) {
      setTimeout(reloadWhenFree, 500)
      return
    }
    sessionStorage.setItem(KEPT, JSON.stringify(current))
    location.reload()
  }

  // On your first visit there's no copy yet, so the page is already the latest version.
  let isCopy = serviceWorker.controller !== null
  serviceWorker.addEventListener('controllerchange', () => {
    // Never twice in a row, so nothing can make it reload over and over.
    const justReloaded = saved !== null && performance.now() < 60_000
    if (isCopy && !justReloaded) reloadWhenFree()
    isCopy = true
  })

  // Browsers look for a new version when they open a page, but an app can stay open
  // for days, above all on a phone. So this also looks when you come back to it.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return
    const registration = await serviceWorker.getRegistration()
    registration?.update().catch(() => {}) // you may be offline
  })
}

/** Like useState, but the value is still there after a reload for a new version. */
export function useKept<Value>(name: string, start: () => Value) {
  const state = useState(() => (name in before ? (before[name] as Value) : start()))
  useEffect(() => {
    delete before[name]
    current[name] = state[0]
  })
  return state
}
