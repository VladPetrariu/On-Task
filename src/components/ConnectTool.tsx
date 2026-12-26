import { handOver, type User } from '../storage/firebase.ts'

/** Asks before letting the command-line tool on this computer use your account. */
export function ConnectTool({ user, tool }: { user: User; tool: string }) {
  return (
    <main className="sign-in">
      <img src="/icon.svg" alt="" width={72} height={72} />
      <h1>Connect this computer?</h1>
      <p>
        On Task’s command-line tool, and Claude when you ask it, will be able to see, change and delete the tasks,
        calendars and notes in <b>{user.email}</b>. Only connect if you just asked for this.
      </p>
      <button type="button" className="google" onClick={() => handOver(user, tool)}>
        Connect
      </button>
      <button type="button" className="plain-button" onClick={() => location.replace('/')}>
        Not now
      </button>
    </main>
  )
}
