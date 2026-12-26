import { createContext, useContext } from 'react'
import type { Day } from './dates.ts'
import type { NewTask, Task, TaskFields } from '../storage/tasks.ts'

/** What any part of the screen can do with tasks. Planner provides these. */
export interface Actions {
  /** Adds a task and gives back its id. */
  add(task: NewTask): string
  change(id: string, changes: Partial<TaskFields>): void
  remove(task: Task): void
  open(task: Task): void
  /** Opens the screen for a new task. It isn't added until there's something to keep. */
  start(day: Day | null): void
}

export const ActionsContext = createContext<Actions | null>(null)

export function useActions(): Actions {
  return useContext(ActionsContext)!
}
