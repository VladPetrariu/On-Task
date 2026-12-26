import { Plus } from 'lucide-react'
import { useActions } from '../lib/actions.ts'
import { useDropZone } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'
import { Composer } from './Composer.tsx'
import { TaskList } from './TaskList.tsx'

/** Things to do that don't have a day. */
export function AnytimeList({ tasks }: { tasks: Task[] | undefined }) {
  const { start } = useActions()
  const toDo = tasks?.filter((task) => !task.done) ?? []
  const done = tasks?.filter((task) => task.done) ?? []
  const { dropIndex, zoneProps } = useDropZone(null, toDo)

  return (
    <aside
      className="anytime"
      aria-label="Anytime"
      data-receiving={dropIndex !== null || undefined}
      {...zoneProps}
    >
      <header className="anytime-top">
        <h2>Anytime</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Add a task without a day"
          title="Add a task without a day"
          onClick={() => start(null)}
        >
          <Plus size={18} />
        </button>
      </header>
      <Composer />
      <TaskList tasks={toDo} dropIndex={dropIndex} />
      {tasks?.length === 0 && (
        <p className="hint">
          Keep things here that you want to do but that don’t need a date. Give one a day when you’re ready for it.
        </p>
      )}
      {done.length > 0 && (
        <details>
          <summary>Done ({done.length})</summary>
          <TaskList tasks={done} />
        </details>
      )}
    </aside>
  )
}
