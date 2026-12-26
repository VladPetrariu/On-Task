import { Check, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useActions } from '../lib/actions.ts'
import { FIRST_DAY, isRealDay, LAST_DAY, weekdayName, type Day } from '../lib/dates.ts'
import { useAutosave } from '../lib/hooks.ts'
import { calendarOf, type Calendar } from '../storage/calendars.ts'
import { MAX_NOTES, MAX_TITLE, watchTask, type Store, type Task, type TaskFields } from '../storage/tasks.ts'
import { AutoTextarea } from './AutoTextarea.tsx'
import { ColorPicker } from './ColorPicker.tsx'
import { SubtaskList } from './SubtaskList.tsx'

interface Props {
  store: Store
  calendars: Calendar[]
  /** The task as it was when you clicked it. */
  opened: Task
  onClose: () => void
}

/** A task opened up, with everything about it. There's no save button: changes save themselves. */
export function TaskDetail({ store, calendars, opened, onClose }: Props) {
  const { change, remove } = useActions()
  const dialog = useRef<HTMLDialogElement>(null)
  const notesId = useId()
  const dayId = useId()
  const calendarId = useId()

  // Follows the task itself, so it stays open if you move it to another month
  // and shows changes made on your other devices.
  const [task, setTask] = useState(opened)
  useEffect(
    () => watchTask(store, opened.id, (latest) => (latest ? setTask(latest) : onClose()), console.error),
    [store, opened.id, onClose],
  )

  useEffect(() => {
    if (dialog.current!.open) return
    dialog.current!.showModal()
    dialog.current!.focus()
  }, [])

  // Browsers report a closed dialog slightly late. Waiting for that would ignore
  // you if you opened the same task again straight away.
  function close() {
    dialog.current!.close()
    onClose()
  }

  const isDeleted = useRef(false)
  function save(changes: Partial<TaskFields>) {
    if (!isDeleted.current) change(task.id, changes)
  }

  const [title, setTitle] = useAutosave(task.title, (title) => {
    if (title.trim()) save({ title: title.trim() })
  })
  const [notes, setNotes] = useAutosave(task.notes, (notes) => save({ notes }))
  const [subtasks, setSubtasks] = useAutosave(task.subtasks, (subtasks) => save({ subtasks }))

  function moveTo(date: Day | null) {
    save({ date, order: Date.now() })
  }

  function deleteTask() {
    isDeleted.current = true
    // Includes anything typed in the last moment, so Undo brings all of it back.
    remove({ ...task, title: title.trim() || task.title, notes, subtasks })
  }

  return (
    <dialog
      ref={dialog}
      className="detail"
      tabIndex={-1}
      aria-label={task.title}
      data-done={task.done || undefined}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault() // Esc, or the back gesture on Android
        close()
      }}
      onMouseDown={(event) => {
        // The dialog itself is only hit when you click the dimmed area around it.
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="detail-page">
        <div className="detail-bar">
          <button
            type="button"
            className="done-button"
            aria-pressed={task.done}
            onClick={() => save({ done: !task.done })}
          >
            <span className="done-mark">
              <Check size={12} strokeWidth={3} />
            </span>
            Task done
          </button>
          <button type="button" className="icon-button" aria-label="Delete task" title="Delete task" onClick={deleteTask}>
            <Trash2 size={17} />
          </button>
          <button type="button" className="icon-button" aria-label="Close" title="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>

        <AutoTextarea
          className="detail-title"
          aria-label="Task name"
          value={title}
          maxLength={MAX_TITLE}
          onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            event.currentTarget.blur()
          }}
          onBlur={() => {
            if (!title.trim()) setTitle(task.title)
          }}
        />

        <div className="field">
          <span className="field-name">Colour</span>
          <ColorPicker value={task.color} onChange={(color) => save({ color })} labels />
        </div>
        <div className="field">
          <label className="field-name" htmlFor={dayId}>
            Day
          </label>
          <DayInput id={dayId} value={task.date} onChange={moveTo} />
          {task.date ? (
            <>
              <span className="field-note">{weekdayName(task.date)}</span>
              <button type="button" className="plain-button field-action" onClick={() => moveTo(null)}>
                Move to Anytime
              </button>
            </>
          ) : (
            <span className="field-note">In your Anytime list</span>
          )}
        </div>

        {calendars.length > 1 && (
          <div className="field">
            <label className="field-name" htmlFor={calendarId}>
              Calendar
            </label>
            <select
              id={calendarId}
              className="calendar-input"
              value={calendarOf(task, calendars).id}
              onChange={(event) => save({ calendar: event.target.value, order: Date.now() })}
            >
              {calendars.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}

        <SubtaskList subtasks={subtasks} onChange={setSubtasks} />

        <section>
          <h3>
            <label htmlFor={notesId}>Notes</label>
          </h3>
          <AutoTextarea
            id={notesId}
            className="notes"
            placeholder="Explain the task, or keep details and links here"
            value={notes}
            maxLength={MAX_NOTES}
            onChange={(event) => setNotes(event.target.value)}
          />
        </section>
      </div>
    </dialog>
  )
}

function DayInput({ id, value, onChange }: { id: string; value: Day | null; onChange: (day: Day) => void }) {
  // What's being typed. Browsers report unfinished dates too, such as the year
  // 0002 on the way to 2026, so only real days are saved.
  const [typing, setTyping] = useState<string | null>(null)
  return (
    <input
      id={id}
      type="date"
      className="day-input"
      min={FIRST_DAY}
      max={LAST_DAY}
      value={typing ?? value ?? ''}
      onChange={(event) => {
        const day = event.target.value
        setTyping(day)
        if (isRealDay(day)) onChange(day)
      }}
      onBlur={() => setTyping(null)}
    />
  )
}
