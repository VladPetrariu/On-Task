import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useActions } from '../lib/actions.ts'
import { MAX_TITLE, type Color } from '../storage/tasks.ts'
import { ColorPicker } from './ColorPicker.tsx'

const PLACEHOLDER = 'Something to do, no deadline'

/** The box for adding to the Anytime list. Enter adds one and leaves the box ready for the next. */
export function Composer() {
  const { add } = useActions()
  const [title, setTitle] = useState('')
  const [color, setColor] = useState<Color | null>(null)

  const typed = useRef({ title, color })
  useEffect(() => {
    typed.current = { title, color }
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

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') clear()
  }

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      onKeyDown={cancelOnEscape}
    >
      <input
        className="composer-title"
        aria-label={PLACEHOLDER}
        placeholder={PLACEHOLDER}
        value={title}
        maxLength={MAX_TITLE}
        autoComplete="off"
        enterKeyHint="done"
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
