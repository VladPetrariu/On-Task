import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { useActions } from '../lib/actions.ts'
import type { Day } from '../lib/dates.ts'
import { MAX_TITLE, type Color } from '../storage/tasks.ts'
import { ColorPicker } from './ColorPicker.tsx'

interface Props {
  /** The day new tasks go on, or null for the Anytime list. */
  date: Day | null
  placeholder: string
  /** How many tasks are above the box. It stays in view as you add to them. */
  tasksAbove?: number
  /** For a box that opens when needed: called when it should close again. */
  onClose?: () => void
}

/** The box for adding tasks. Enter adds one and leaves the box ready for the next. */
export function Composer({ date, placeholder, tasksAbove, onClose }: Props) {
  const { add } = useActions()
  const [title, setTitle] = useState('')
  const [color, setColor] = useState<Color | null>(null)

  const typed = useRef({ title, color, date })
  useEffect(() => {
    typed.current = { title, color, date }
  })

  function submit() {
    const task = typed.current
    if (task.title.trim()) add({ ...task, title: task.title.trim() })
    clear()
  }

  function clear() {
    typed.current = { ...typed.current, title: '' }
    setTitle('')
    setColor(null)
  }

  // Anything still typed when the box goes away is added, so nothing gets lost.
  const submitLatest = useRef(submit)
  useEffect(() => () => submitLatest.current(), [])

  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (form.current!.contains(document.activeElement)) form.current!.scrollIntoView({ block: 'nearest' })
  }, [tasksAbove])

  function closeOnLeave(event: FocusEvent<HTMLFormElement>) {
    const stillInside = event.currentTarget.contains(event.relatedTarget)
    const switchedApp = event.target === document.activeElement
    if (!stillInside && !switchedApp) onClose?.()
  }

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    clear()
    onClose?.()
  }

  return (
    <form
      ref={form}
      className="composer"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      onBlur={closeOnLeave}
      onKeyDown={cancelOnEscape}
    >
      <input
        className="composer-title"
        aria-label={placeholder}
        placeholder={placeholder}
        value={title}
        maxLength={MAX_TITLE}
        autoComplete="off"
        enterKeyHint="done"
        autoFocus={Boolean(onClose)}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="composer-options">
        <ColorPicker value={color} onChange={setColor} />
        <button
          type="submit"
          className="composer-add"
          disabled={!title.trim()}
          // Keeps the cursor in the text, and a phone's keyboard open, for the next one.
          onMouseDown={(event) => event.preventDefault()}
        >
          Add
        </button>
      </div>
    </form>
  )
}
