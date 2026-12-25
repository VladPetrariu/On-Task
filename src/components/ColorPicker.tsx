import type { Color } from '../storage/tasks.ts'

const CHOICES: { color: Color | null; label: string }[] = [
  { color: null, label: 'None' },
  { color: 'red', label: 'Red' },
  { color: 'orange', label: 'Orange' },
  { color: 'yellow', label: 'Yellow' },
]

interface Props {
  value: Color | null
  onChange: (color: Color | null) => void
  /** Shows the names next to the colours. */
  labels?: boolean
}

export function ColorPicker({ value, onChange, labels = false }: Props) {
  return (
    // Without this, clicking a colour would take the cursor out of the text you're typing.
    <div className="colors" role="group" aria-label="Colour" onMouseDown={(event) => event.preventDefault()}>
      {CHOICES.map(({ color, label }) => (
        <button
          key={label}
          type="button"
          className="color"
          data-color={color}
          title={labels ? undefined : label}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
        >
          <span className="swatch" />
          <span className={labels ? undefined : 'visually-hidden'}>{label}</span>
        </button>
      ))}
    </div>
  )
}
