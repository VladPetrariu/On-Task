// Dragging a task to another day, to the Anytime list, or to a new place in its list.

import { createContext, useContext, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import type { Task } from '../storage/tasks.ts'
import { useActions } from './actions.ts'
import type { Day } from './dates.ts'

/** A day, or null for the Anytime list. */
type List = Day | null

interface Drag {
  task: Task | null
  /** Where the task would land if you let go now. */
  target: { list: List; index: number } | null
  start(task: Task): void
  hover(list: List, index: number): void
  end(): void
}

const DragContext = createContext<Drag | null>(null)

/** The part of the screen where tasks can be dragged around. */
export function DragArea({ className, children }: { className: string; children: ReactNode }) {
  const [task, setTask] = useState<Task | null>(null)
  const [target, setTarget] = useState<Drag['target']>(null)

  const drag = useMemo<Drag>(
    () => ({
      task,
      target,
      start: setTask,
      hover(list, index) {
        if (target?.list !== list || target.index !== index) setTarget({ list, index })
      },
      end() {
        setTask(null)
        setTarget(null)
      },
    }),
    [task, target],
  )

  return (
    <DragContext value={drag}>
      <div
        className={className}
        // Drop zones stop this event, so it only arrives when you're not over one.
        onDragOver={() => setTarget(null)}
        // The mouse doesn't move during a drag, only the task does, so by now it has ended.
        // The browser doesn't always say so if the card has scrolled far away since.
        onMouseMove={task ? drag.end : undefined}
      >
        {children}
      </div>
    </DragContext>
  )
}

/** Makes a task card draggable. */
export function useDraggable(task: Task) {
  const drag = useContext(DragContext)!
  return {
    draggable: true,
    'data-dragging': drag.task?.id === task.id || undefined,
    onDragStart(event: DragEvent) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', task.title)
      // Wait a moment so the picture under the cursor is taken before the card fades.
      setTimeout(() => drag.start(task))
    },
    onDragEnd: drag.end,
  }
}

/** Lets a day or the Anytime list receive tasks. */
export function useDropZone(list: List, tasks: Task[]) {
  const drag = useContext(DragContext)!
  const { change } = useActions()

  return {
    dropIndex: drag.target && drag.target.list === list ? drag.target.index : null,
    zoneProps: {
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!drag.task) return
        event.preventDefault() // allows dropping here
        event.stopPropagation()
        const cards = [...(event.currentTarget.querySelector('.cards')?.children ?? [])]
        const below = cards.findIndex((card) => {
          const box = card.getBoundingClientRect()
          return event.clientY < box.top + box.height / 2
        })
        drag.hover(list, below === -1 ? tasks.length : Math.min(below, tasks.length))
      },
      onDrop(event: DragEvent) {
        const { task, target } = drag
        if (!task || !target) return
        event.preventDefault()
        drag.end()
        const before = tasks[target.index - 1]
        const after = tasks[target.index]
        // Dropped right where it already was.
        if (before?.id === task.id || after?.id === task.id) return
        change(task.id, { date: list, order: orderBetween(before, after) })
      },
    },
  }
}

/** A position between two neighbours, either of which may be missing. */
function orderBetween(before?: Task, after?: Task): number {
  if (before && after) return (before.order + after.order) / 2
  if (before) return Math.max(Date.now(), before.order + 1)
  if (after) return after.order - 1000
  return Date.now()
}
