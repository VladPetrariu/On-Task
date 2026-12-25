import { Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_SUBTASKS, MAX_TITLE, type Subtask } from '../storage/tasks.ts'
import { AutoTextarea } from './AutoTextarea.tsx'

interface Props {
  subtasks: Subtask[]
  onChange: (subtasks: Subtask[]) => void
}

export function SubtaskList({ subtasks, onChange }: Props) {
  const [adding, setAdding] = useState('')
  const addBox = useRef<HTMLInputElement>(null)
  const finished = subtasks.filter((subtask) => subtask.done).length

  function add() {
    const title = adding.trim()
    if (title) onChange([...subtasks, { id: crypto.randomUUID(), title, done: false }])
    setAdding('')
  }

  function edit(id: string, changes: Partial<Subtask>) {
    onChange(subtasks.map((subtask) => (subtask.id === id ? { ...subtask, ...changes } : subtask)))
  }

  function remove(id: string) {
    onChange(subtasks.filter((subtask) => subtask.id !== id))
  }

  return (
    <section>
      <h3>
        Subtasks
        {subtasks.length > 0 && (
          <span className="count">
            {finished} of {subtasks.length} done
          </span>
        )}
      </h3>
      <ul>
        {subtasks.map((subtask) => (
          <li key={subtask.id} className="subtask" data-done={subtask.done || undefined}>
            <input
              type="checkbox"
              className="check"
              aria-label={`Subtask done: ${subtask.title}`}
              checked={subtask.done}
              onChange={(event) => edit(subtask.id, { done: event.target.checked })}
            />
            <AutoTextarea
              className="subtask-title"
              aria-label="Subtask"
              value={subtask.title}
              maxLength={MAX_TITLE}
              onChange={(event) => edit(subtask.id, { title: event.target.value.replace(/\s*\n\s*/g, ' ') })}
              onKeyDown={(event) => {
                const deletesEmpty = event.key === 'Backspace' && subtask.title === ''
                if (event.key !== 'Enter' && !deletesEmpty) return
                event.preventDefault()
                addBox.current?.focus()
              }}
              // Leaving a subtask empty removes it.
              onBlur={() => {
                if (!subtask.title.trim()) remove(subtask.id)
              }}
            />
            <button
              type="button"
              className="icon-button subtask-remove"
              aria-label={`Remove subtask: ${subtask.title}`}
              onClick={() => remove(subtask.id)}
            >
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>
      {subtasks.length < MAX_SUBTASKS && (
        <form
          className="subtask subtask-add"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <Plus size={16} aria-hidden="true" />
          <input
            ref={addBox}
            className="subtask-title"
            aria-label="Add a subtask"
            placeholder="Add a subtask"
            autoComplete="off"
            enterKeyHint="done"
            value={adding}
            maxLength={MAX_TITLE}
            onChange={(event) => setAdding(event.target.value)}
            onBlur={add}
          />
        </form>
      )}
    </section>
  )
}
