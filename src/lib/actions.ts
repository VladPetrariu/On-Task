import { createContext, useContext } from 'react'
import type { NewTask, Task, TaskFields } from '../storage/tasks.ts'

/** What any part of the screen can do with tasks. Planner provides these. */
export interface Actions {
  add(task: NewTask): void
  change(id: string, changes: Partial<TaskFields>): void
  remove(task: Task): void
  open(task: Task): void
}

export const ActionsContext = createContext<Actions | null>(null)

export function useActions(): Actions {
  return useContext(ActionsContext)!
}
