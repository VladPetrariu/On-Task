import { useEffect, useState } from 'react'
import { ConnectTool } from './components/ConnectTool.tsx'
import { Planner } from './components/Planner.tsx'
import { SignIn } from './components/SignIn.tsx'
import { readConnectLink } from './storage/connectLink.ts'
import { watchUser, type User } from './storage/firebase.ts'

export function App() {
  // undefined until we know whether someone is signed in.
  const [user, setUser] = useState<User | null>()
  useEffect(() => watchUser(setUser), [])

  if (user === undefined) return null
  if (!user) return <SignIn />
  const tool = readConnectLink(location.href)
  if (tool) return <ConnectTool user={user} tool={tool} />
  return <Planner key={user.uid} user={user} />
}
