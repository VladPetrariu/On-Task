import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { calendarOf } from '../storage/calendars.ts'
import { watchTasks, type Store, type Task } from '../storage/tasks.ts'
import { monthsAround, type Day, type Month } from './dates.ts'
import type { Pages } from './usePages.ts'

/**
 * Your tasks for the month on screen, kept up to date. The months next to it are
 * loaded too, so their tasks are already there when you scroll to them. So are the
 * tasks in your other calendars, which makes switching to one instant.
 */
export function useTasks(store: Store, month: Month, pages: Pages, onError: (error: Error) => void) {
  const [months, setMonths] = useState<Record<Month, Task[]>>({})
  const [undated, setUndated] = useState<Task[]>() // undefined while loading
  const watching = useRef(new Map<Month, () => void>())

  useEffect(() => {
    const isMoving = watching.current.size > 0
    const load = () => {
      for (const each of monthsAround(month, isMoving ? 2 : 1)) {
        if (watching.current.has(each)) continue
        const stop = watchTasks(
          store,
          { from: `${each}-01`, to: `${each}-31` },
          (tasks) => setMonths((loaded) => ({ ...loaded, [each]: tasks })),
          onError,
        )
        watching.current.set(each, stop)
      }
    }
    // Once you're moving, wait a moment, so months you only fly past aren't loaded.
    const timer = setTimeout(load, isMoving ? 100 : 0)
    return () => clearTimeout(timer)
  }, [store, month, onError])

  useEffect(() => {
    const watched = watching.current
    return () => {
      for (const stop of watched.values()) stop()
      watched.clear()
    }
  }, [store])

  useEffect(() => watchTasks(store, 'anytime', setUndated, onError), [store, onError])

  const { calendars, calendarId } = pages
  const isOnShow = useCallback(
    // Until your calendars have loaded, this goes by what the task itself says.
    (task: Task) => (calendars ? calendarOf(task, calendars).id : task.calendar) === calendarId,
    [calendars, calendarId],
  )

  const byDay = useMemo(() => {
    const days = new Map<Day, Task[]>()
    for (const task of Object.values(months).flat()) {
      if (!isOnShow(task)) continue
      const day = days.get(task.date!)
      if (day) day.push(task)
      else days.set(task.date!, [task])
    }
    return days
  }, [months, isOnShow])

  const anytime = useMemo(() => undated?.filter(isOnShow), [undated, isOnShow])

  return { byDay, anytime }
}
