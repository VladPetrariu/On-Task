import { Check, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { useActions } from '../lib/actions.ts'
import { FIRST_DAY, isRealDay, LAST_DAY, weekdayName, type Day } from '../lib/dates.ts'
import { useAutosave } from '../lib/hooks.ts'
import { calendarOf, type Calendar } from '../storage/calendars.ts'
import { MAX_NOTES, MAX_TITLE, watchTask, type Store, type Task, type TaskFields } from '../storage/tasks.ts'
import { AutoTextarea } from './AutoTextarea.tsx'
import { ColorPicker } from './ColorPicker.tsx'
import { SubtaskList } from './SubtaskList.tsx'

/** For a new task you wrote something in, but never named. */
const UNTITLED = 'Untitled'

interface Props {
  store: Store
  calendars: Calendar[]
  /** The task as it was when you clicked it, or a blank one, without an id, to add a new task. */
  opened: Task
  /** Given the id of a new task, if it went into the list you started it from. */
  onClose: (added?: string) => void
}

/** A task opened up, with everything about it. There's no save button: changes save themselves. */
export function TaskDetail({ store, calendars, opened, onClose }: Props) {
  const { add, change, remove } = useActions()
  const isNew = opened.id === ''
  const dialog = useRef<HTMLDialogElement>(null)
  const notesId = useId()
  const dayId = useId()
  const calendarId = useId()

  // Follows the task itself, so it stays open if you move it to another month
  // and shows changes made on your other devices.
  const [task, setTask] = useState(opened)
  const isFollowing = useRef(false)
  useEffect(() => {
    if (!task.id) return // not added yet
    const follow = (latest: Task | null) => {
      isFollowing.current = true
      if (latest) setTask(latest)
      else onClose()
    }
    return watchTask(store, task.id, follow, console.error)
  }, [store, task.id, onClose])

  useEffect(() => {
    if (dialog.current!.open) return
    dialog.current!.showModal()
    const name = dialog.current!.querySelector('textarea')!
    ;(isNew ? name : dialog.current!).focus()
  }, [])

  // The first half of a double click on a day or a task opens this screen, and the second
  // half lands on it. That shouldn't close it again, press a button or move the cursor.
  const wasPressed = useRef(false)
  function ignoreSecondHalf(event: MouseEvent) {
    if (event.type === 'mousedown' && event.detail === 1) wasPressed.current = true
    if (event.detail < 2 || wasPressed.current) return
    event.preventDefault()
    event.stopPropagation()
  }

  // Browsers report a closed dialog slightly late. Waiting for that would ignore
  // you if you opened the same task again straight away.
  function close() {
    leaveText()
    keepUnnamed()
    dialog.current!.close()
    const isNearby = task.date === opened.date && task.calendar === opened.calendar
    onClose(isNew && isNearby && !isDeleted.current ? id.current : undefined)
  }

  // Leaving the text saves it. That doesn't always happen by itself: tapping a button
  // on an iPhone keeps the cursor where it is.
  function leaveText() {
    const active = document.activeElement
    if (active !== dialog.current && dialog.current!.contains(active)) (active as HTMLElement).blur()
  }

  // Several parts can save in the same instant, before the screen is drawn again,
  // so these are refs. That way a new task is only ever added once.
  const id = useRef(opened.id)
  const filledIn = useRef<Partial<TaskFields>>({ calendar: opened.calendar, date: opened.date })
  const isDeleted = useRef(false)

  /** Saves any part of the task. A new one is added as soon as it has a name. */
  function save(changes: Partial<TaskFields>) {
    if (isDeleted.current) return
    if (id.current) {
      change(id.current, changes)
    } else {
      filledIn.current = { ...filledIn.current, ...changes }
      const { title } = filledIn.current
      if (title) id.current = add({ ...filledIn.current, title })
    }
    // Until it's followed, nothing else would show the change here.
    if (!isFollowing.current) setTask((task) => ({ ...task, ...changes, id: id.current }))
  }

  const name = isNew && task.title === UNTITLED ? '' : task.title
  const [title, setTitle] = useAutosave(name, (title) => {
    if (title.trim()) save({ title: title.trim() })
  })
  const [notes, setNotes] = useAutosave(task.notes, (notes) => save({ notes }))
  const [subtasks, setSubtasks] = useAutosave(task.subtasks, (subtasks) => save({ subtasks }))

  /** Without a name, a new task is kept once you close it or switch to another app. */
  function keepUnnamed() {
    const { notes, subtasks } = filledIn.current
    if (!id.current && (notes?.trim() || subtasks?.length)) save({ title: UNTITLED })
  }

  // This comes after the autosaves above, so it knows about everything you wrote.
  useEffect(() => {
    const keepIfHidden = () => {
      if (document.hidden) keepUnnamed()
    }
    document.addEventListener('visibilitychange', keepIfHidden)
    return () => {
      document.removeEventListener('visibilitychange', keepIfHidden)
      keepUnnamed()
    }
  }, [])

  function moveTo(date: Day | null) {
    save({ date, order: Date.now() })
  }

  function deleteTask() {
    leaveText()
    isDeleted.current = true
    close()
    if (!id.current) return // never added
    // Includes anything typed in the last moment, so Undo brings all of it back.
    remove({ ...task, id: id.current, title: title.trim() || task.title, notes, subtasks })
  }

  return (
    <dialog
      ref={dialog}
      className="detail"
      tabIndex={-1}
      aria-label={task.title || 'New task'}
      data-done={task.done || undefined}
      onClose={() => onClose()}
      onCancel={(event) => {
        event.preventDefault() // Esc, or the back gesture on Android
        close()
      }}
      onMouseDownCapture={ignoreSecondHalf}
      onClickCapture={ignoreSecondHalf}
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
          placeholder={isNew ? 'New task' : undefined}
          enterKeyHint={isNew ? 'next' : undefined}
          value={title}
          maxLength={MAX_TITLE}
          onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            const addSubtask = isNew && dialog.current!.querySelector<HTMLElement>('.subtask-add input')
            if (addSubtask) addSubtask.focus()
            else event.currentTarget.blur()
          }}
          onBlur={() => {
            if (!title.trim()) setTitle(name)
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
