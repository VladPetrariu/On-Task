import { FileJson, LogOut, Sheet } from 'lucide-react'
import { getToday } from '../lib/dates.ts'
import { fetchEverything, toCsv, toJson } from '../storage/export.ts'
import { errorCode, isSynced, signOut, type User } from '../storage/firebase.ts'
import type { Store } from '../storage/tasks.ts'
import type { Notice } from './NoticeArea.tsx'

interface Props {
  user: User
  store: Store
  onNotice: (notice: Notice) => void
}

export function AccountMenu({ user, store, onNotice }: Props) {
  const name = user.displayName || user.email || 'You'

  async function download(format: 'csv' | 'json') {
    try {
      const everything = await fetchEverything(store)
      const file =
        format === 'csv'
          ? new Blob([toCsv(everything)], { type: 'text/csv' })
          : new Blob([toJson(everything)], { type: 'application/json' })
      saveFile(file, `on-task-${getToday()}.${format}`)
      const tasks = count(everything.tasks.length, 'task')
      const notes = count(everything.notes.length, 'note')
      onNotice({ text: `Downloaded ${format === 'csv' ? tasks : `${tasks} and ${notes}`}` })
    } catch (error) {
      console.error(error)
      onNotice({
        text:
          errorCode(error) === 'unavailable'
            ? 'You’re offline. Connect to download everything.'
            : 'The download didn’t work. Try again.',
      })
    }
  }

  async function leave() {
    const warning = 'Some changes haven’t reached your account yet and would be lost. Sign out anyway?'
    if ((await isSynced()) || confirm(warning)) await signOut()
  }

  return (
    <>
      <button type="button" className="account" popoverTarget="account-menu" aria-label={`Account and downloads, ${name}`}>
        <span className="avatar">{name[0]!.toUpperCase()}</span>
        <span className="account-name">{name}</span>
      </button>
      <div id="account-menu" className="menu" popover="auto">
        <div className="menu-who">
          <b>{name}</b>
          {user.email !== name && <span>{user.email}</span>}
        </div>
        <h2>Download</h2>
        <MenuItem onClick={() => download('csv')}>
          <Sheet size={17} />
          <span>
            As a spreadsheet
            <small>All your tasks, for Excel, Google Sheets or Notion</small>
          </span>
        </MenuItem>
        <MenuItem onClick={() => download('json')}>
          <FileJson size={17} />
          <span>
            As a full backup
            <small>A JSON file with everything, notes too</small>
          </span>
        </MenuItem>
        <hr />
        <MenuItem onClick={leave}>
          <LogOut size={17} />
          Sign out
        </MenuItem>
      </div>
    </>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="menu-item" popoverTarget="account-menu" popoverTargetAction="hide" onClick={onClick}>
      {children}
    </button>
  )
}

function count(number: number, thing: string): string {
  return `${number} ${thing}${number === 1 ? '' : 's'}`
}

function saveFile(contents: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(contents)
  link.download = name
  link.click()
  // Give the browser time to start saving before the file is let go.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
