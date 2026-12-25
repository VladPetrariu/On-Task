import { useEffect } from 'react'

export interface Notice {
  text: string
  action?: { label: string; run: () => void }
}

interface Props {
  notice: Notice | null
  onDone: () => void
}

/** Short messages at the bottom of the screen, such as "Deleted" with Undo. */
export function NoticeArea({ notice, onDone }: Props) {
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(onDone, 8000)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <div className="notice-area" role="status">
      {notice && (
        <div className="notice">
          <span className="notice-text">{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              className="plain-button"
              onClick={() => {
                notice.action!.run()
                onDone()
              }}
            >
              {notice.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
