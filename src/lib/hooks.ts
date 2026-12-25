import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getToday } from './dates.ts'

/** Today's day. Moves on at midnight, even if the app stays open. */
export function useToday() {
  const [today, setToday] = useState(getToday)
  useEffect(() => {
    const check = () => setToday(getToday())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

/** Whether the screen matches a CSS media query, such as '(max-width: 700px)'. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches)
}

function subscribeToConnection(onChange: () => void) {
  addEventListener('online', onChange)
  addEventListener('offline', onChange)
  return () => {
    removeEventListener('online', onChange)
    removeEventListener('offline', onChange)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeToConnection, () => navigator.onLine)
}

/**
 * For anything you type into. Changes show at once and are saved shortly after
 * you stop, or straight away if you leave the text or switch to another app.
 */
export function useAutosave<Value>(saved: Value, save: (value: Value) => void) {
  // What you've typed, until the saved copy catches up. Null when they match.
  const [draft, setDraft] = useState<Value | null>(null)
  const unsaved = useRef<Value | null>(null)
  const latestSave = useRef(save)
  useEffect(() => {
    latestSave.current = save
  })

  const saveNow = useCallback(() => {
    if (unsaved.current === null) return
    latestSave.current(unsaved.current)
    unsaved.current = null
  }, [])

  const change = useCallback((value: Value) => {
    unsaved.current = value
    setDraft(value)
  }, [])

  useEffect(() => {
    if (draft === null) return
    if (JSON.stringify(draft) === JSON.stringify(saved)) {
      // Caught up, so go back to following changes from your other devices.
      unsaved.current = null
      setDraft(null)
      return
    }
    const timer = setTimeout(saveNow, 500)
    return () => clearTimeout(timer)
  }, [draft, saved, saveNow])

  // A page that's closing may have no time left to save, above all on phones, so
  // this doesn't wait once you've left the text or switched to another app.
  useEffect(() => {
    const saveIfHidden = () => {
      if (document.hidden) saveNow()
    }
    addEventListener('focusout', saveNow)
    document.addEventListener('visibilitychange', saveIfHidden)
    return () => {
      removeEventListener('focusout', saveNow)
      document.removeEventListener('visibilitychange', saveIfHidden)
      saveNow()
    }
  }, [saveNow])

  return [draft ?? saved, change] as const
}
