import { useEffect, useMemo, useRef, useState } from 'react'
import { watchTasks, type Store, type Task } from '../storage/tasks.ts'
import { addMonths, type Day, type Month } from './dates.ts'

/**
 * Your tasks for the month on screen, kept up to date.
 *
 * The months on either side are loaded too. They fill in the days that spill
 * over the edges of the grid, and make moving to the next month instant.
 */
export function useTasks(store: Store, month: Month, onError: (error: Error) => void) {
  const [months, setMonths] = useState<Record<Month, Task[]>>({})
  const [anytime, setAnytime] = useState<Task[]>() // undefined while loading
  const watching = useRef(new Map<Month, () => void>())

  useEffect(() => {
    for (const each of [addMonths(month, -1), month, addMonths(month, 1)]) {
      if (watching.current.has(each)) continue
      const stop = watchTasks(
        store,
        { from: `${each}-01`, to: `${each}-31` },
        (tasks) => setMonths((loaded) => ({ ...loaded, [each]: tasks })),
        onError,
      )
      watching.current.set(each, stop)
    }
  }, [store, month, onError])

  useEffect(() => {
    const watched = watching.current
    return () => {
      for (const stop of watched.values()) stop()
      watched.clear()
    }
  }, [store])

  useEffect(() => watchTasks(store, 'anytime', setAnytime, onError), [store, onError])

  const byDay = useMemo(() => {
    const days = new Map<Day, Task[]>()
    for (const task of Object.values(months).flat()) {
      const day = days.get(task.date!)
      if (day) day.push(task)
      else days.set(task.date!, [task])
    }
    return days
  }, [months])

  return { byDay, anytime }
}
