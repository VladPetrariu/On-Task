import { AlignLeft } from 'lucide-react'
import { useActions } from '../lib/actions.ts'
import { useDraggable } from '../lib/drag.tsx'
import type { Task } from '../storage/tasks.ts'

interface Props {
  tasks: Task[]
  /** While dragging: the position to mark as the landing spot. */
  dropIndex?: number | null
  /** -1 leaves the tasks out when moving around with the Tab key. */
  tabIndex?: 0 | -1
}

export function TaskList({ tasks, dropIndex = null, tabIndex = 0 }: Props) {
  if (tasks.length === 0) return null
  const last = tasks.length - 1
  return (
    <ul className="cards">
      {tasks.map((task, index) => (
        <TaskCard
          key={task.id}
          task={task}
          tabIndex={tabIndex}
          drop={dropIndex === index ? 'before' : index === last && dropIndex! > last ? 'after' : undefined}
        />
      ))}
    </ul>
  )
}

function TaskCard({ task, tabIndex, drop }: { task: Task; tabIndex: 0 | -1; drop?: 'before' | 'after' }) {
  const { change, open } = useActions()
  const draggable = useDraggable(task)
  const finished = task.subtasks.filter((subtask) => subtask.done).length

  return (
    <li
      className="card"
      data-id={task.id}
      data-color={task.color}
      data-done={task.done || undefined}
      data-drop={drop}
      {...draggable}
    >
      <input
        type="checkbox"
        className="check"
        tabIndex={tabIndex}
        aria-label={`Task done: ${task.title}`}
        checked={task.done}
        onChange={(event) => change(task.id, { done: event.target.checked })}
      />
      {/* Not a <button>, because Firefox can't drag a card by a button inside it. */}
      <div
        className="card-open"
        role="button"
        tabIndex={tabIndex}
        onClick={() => open(task)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          open(task)
        }}
      >
        <span className="card-title">{task.title}</span>
        {task.color && <span className="visually-hidden">, {task.color}</span>}
        {(task.subtasks.length > 0 || task.notes) && (
          <span className="card-extras">
            {task.subtasks.length > 0 && (
              <span aria-label={`${finished} of ${task.subtasks.length} subtasks done`}>
                {finished}/{task.subtasks.length}
              </span>
            )}
            {task.notes && <AlignLeft size={13} aria-label="Has notes" />}
          </span>
        )}
      </div>
    </li>
  )
}
