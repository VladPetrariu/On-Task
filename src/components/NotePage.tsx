import { useEffect, useImperativeHandle, useRef, useState, type ClipboardEvent, type Ref } from 'react'
import { useAutosave } from '../lib/hooks.ts'
import { nameOf } from '../lib/usePages.ts'
import {
  addNote,
  deleteNote,
  MAX_NOTE_TEXT,
  MAX_NOTE_TITLE,
  updateNote,
  type Note,
  type NoteFields,
} from '../storage/notes.ts'
import type { Store } from '../storage/tasks.ts'
import { AutoTextarea } from './AutoTextarea.tsx'

export interface NoteHandle {
  remove(): void
}

interface Props {
  ref: Ref<NoteHandle>
  store: Store
  id: string
  /** The note as it's stored. A new one isn't, until there's something in it. */
  note: Note | undefined
  /** Tells you if a change couldn't be saved. */
  save: (saved: Promise<void>) => void
  /** These get the note with everything you typed, up to the last moment. */
  onRemove: (note: Note) => void
  onGone: (note: Note) => void
}

/** A note to write in: a title and plain text. It saves itself. */
export function NotePage({ ref, store, id, note, save, onRemove, onGone }: Props) {
  // As it was when we last saw it, in case it's deleted on another device.
  const [stored, setStored] = useState(note)
  if (note && note !== stored) setStored(note)

  // Both texts can be saved in the same instant, so these are refs. That way a new note
  // is only ever added once.
  const isStored = useRef(note !== undefined)
  const isDeleted = useRef(false)
  const wasEdited = useRef(false)
  // If the note was deleted elsewhere while you wrote in it offline, this is what you wrote.
  const refused = useRef<Partial<NoteFields>>({})

  function change(changes: Partial<NoteFields>) {
    if (isDeleted.current) return
    wasEdited.current = true
    if (isStored.current) {
      const saved = updateNote(store, id, changes).catch((error) => {
        refused.current = { ...refused.current, ...changes }
        throw error
      })
      save(saved)
    } else if (changes.title?.trim() || changes.text?.trim()) {
      isStored.current = true
      save(addNote(store, id, changes))
    }
  }

  const [title, setTitle] = useAutosave(stored?.title ?? '', (title) => change({ title }))
  const [text, setText] = useAutosave(stored?.text ?? '', (text) => change({ text }))

  // A note that you emptied isn't kept when you leave. This comes after the autosaves
  // above, so it has the last word.
  const isEmpty = useRef(false)
  useEffect(() => {
    isEmpty.current = !title.trim() && !text.trim()
  })
  useEffect(
    () => () => {
      const isLeftover = isEmpty.current && wasEdited.current && isStored.current && !isDeleted.current
      if (isLeftover) save(deleteNote(store, id))
    },
    [],
  )

  const isGone = stored !== undefined && note === undefined
  useEffect(() => {
    if (!isGone || isDeleted.current) return
    isDeleted.current = true
    onGone({ ...stored, title, text, ...refused.current })
  }, [isGone])

  useImperativeHandle(ref, () => ({
    remove() {
      isDeleted.current = true
      onRemove({ ...stored!, title, text })
    },
  }))

  const textBox = useRef<HTMLTextAreaElement>(null)
  function goToText() {
    textBox.current!.setSelectionRange(0, 0) // at the start, so a long note doesn't scroll to its end
    textBox.current!.focus()
  }

  /** Text copied from somewhere else usually has its title on the first line. */
  function pasteWholeNote(event: ClipboardEvent) {
    const [first, ...rest] = event.clipboardData.getData('text/plain').trim().split(/\r?\n/)
    if (title || rest.length === 0) return
    event.preventDefault()
    const fits = first!.length <= MAX_NOTE_TITLE
    if (fits) setTitle(first!)
    const pasted = (fits ? rest : [first, ...rest]).join('\n').replace(/^\n+/, '')
    setText((text ? `${pasted}\n${text}` : pasted).slice(0, MAX_NOTE_TEXT))
    goToText()
  }

  return (
    <main className="note" aria-label={nameOf({ title })}>
      <div className="note-page">
        <AutoTextarea
          className="note-title"
          aria-label="Title"
          placeholder="Untitled"
          enterKeyHint="next"
          autoFocus={!note}
          value={title}
          maxLength={MAX_NOTE_TITLE}
          onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
          onPaste={pasteWholeNote}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            goToText()
          }}
        />
        <AutoTextarea
          ref={textBox}
          className="note-text"
          aria-label="Text"
          placeholder="Write anything here"
          value={text}
          maxLength={MAX_NOTE_TEXT}
          onChange={(event) => setText(event.target.value)}
        />
        {text.length >= MAX_NOTE_TEXT && (
          <p className="hint" role="status">
            This note is full. Carry on in a new one.
          </p>
        )}
      </div>
    </main>
  )
}
