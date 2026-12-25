// Lets the command-line tool in cli/ reach your tasks. You allow it once, in the
// app. After that this computer remembers, and everything the tool does goes
// through the same privacy rules as the app.

import { deleteApp, initializeServerApp, type FirebaseOptions } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, setLogLevel } from 'firebase/firestore'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { text } from 'node:stream/consumers'
import { connectLink } from './connectLink.ts'
import type { Store } from './tasks.ts'

interface Settings {
  firebase: FirebaseOptions
  app: string
  emulators: boolean
  /** Outside the project folder, so it can't end up on GitHub. */
  sessionFile: string
}

function readSettings(): Settings {
  const env = process.env
  if (!env.VITE_FIREBASE_API_KEY) {
    try {
      process.loadEnvFile(join(import.meta.dirname, '../../.env.local'))
    } catch {
      throw new Error('No Firebase settings found. Copy .env.example to .env.local and fill it in.')
    }
  }
  const emulators = Boolean(env.VITE_USE_EMULATORS)
  const folder = env.ON_TASK_FOLDER ?? join(homedir(), '.config', 'on-task')
  return {
    firebase: {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    },
    app: emulators ? 'http://localhost:5173' : `https://${env.VITE_FIREBASE_AUTH_DOMAIN}`,
    emulators,
    sessionFile: join(folder, `${env.VITE_FIREBASE_PROJECT_ID}.json`),
  }
}

const PATIENCE = 10 * 60_000

/** Waits for you to click Connect in the app, then remembers your sign-in. */
export function connect(openApp: (link: string) => void): Promise<void> {
  const settings = readSettings()
  const key = randomUUID()

  return new Promise((resolve, reject) => {
    const server = createServer(async (request, response) => {
      // Only the page opened below knows the key. Without it, any website you have
      // open could connect this tool to somebody else's account.
      if (request.method !== 'POST' || request.url !== `/${key}`) {
        response.writeHead(404).end()
        return
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
      try {
        const refreshToken = new URLSearchParams(await text(request)).get('refreshToken') ?? ''
        await startSession(settings, refreshToken) // makes sure it works before saving it
        await remember(settings, refreshToken)
        response.end(page('Connected', 'You can close this tab.'))
        resolve()
      } catch (error) {
        response.end(page('That didn’t work', 'The terminal says why.'))
        reject(error)
      }
      server.close()
    })
    server.on('error', reject)
    server.listen(0, 'localhost', () => {
      openApp(connectLink(settings.app, (server.address() as AddressInfo).port, key))
    })
    setTimeout(() => {
      server.close()
      reject(new Error('Stopped waiting after 10 minutes. Run connect again when you’re ready.'))
    }, PATIENCE).unref()
  })
}

/** Makes this computer forget your sign-in. */
export async function disconnect(): Promise<void> {
  await rm(readSettings().sessionFile, { force: true })
}

/** Opens your tasks. Close it when you're done, or the program keeps running. */
export async function openStore(): Promise<{ store: Store; email: string; close: () => Promise<void> }> {
  const settings = readSettings()
  const saved = await readFile(settings.sessionFile, 'utf8').catch(() => {
    throw new Error('Not connected yet. Run: node cli/calendar.ts connect')
  })
  const { idToken, userId, email } = await startSession(settings, JSON.parse(saved).refreshToken)

  setLogLevel('error')
  const app = initializeServerApp(settings.firebase, { authIdToken: idToken })
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (settings.emulators) {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, 'localhost', 8085)
  }
  await auth.authStateReady()
  return { store: { db, userId }, email, close: () => deleteApp(app) }
}

/** Trades the remembered sign-in for one that works for the next hour. */
async function startSession({ firebase, emulators }: Settings, refreshToken: string) {
  const server = emulators ? 'http://localhost:9099/securetoken.googleapis.com' : 'https://securetoken.googleapis.com'
  const response = await fetch(`${server}/v1/token?key=${firebase.apiKey}`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  }).catch(() => {
    throw new Error('Couldn’t reach Firebase. Check your connection and try again.')
  })
  const answer = await response.json()
  if (!response.ok) {
    throw new Error(`Firebase didn’t accept the sign-in (${answer.error?.message}). Run: node cli/calendar.ts connect`)
  }
  const idToken: string = answer.id_token
  const details = JSON.parse(Buffer.from(idToken.split('.')[1]!, 'base64url').toString())
  return { idToken, userId: String(answer.user_id), email: String(details.email) }
}

async function remember({ sessionFile }: Settings, refreshToken: string): Promise<void> {
  await mkdir(dirname(sessionFile), { recursive: true, mode: 0o700 })
  // Made from scratch each time, so it's always private to your user account.
  await rm(sessionFile, { force: true })
  await writeFile(sessionFile, JSON.stringify({ refreshToken }), { mode: 0o600, flag: 'wx' })
}

function page(title: string, message: string): string {
  return `<!doctype html>
<html lang="en">
  <meta name="viewport" content="width=device-width">
  <title>On Task</title>
  <style>
    body { display: grid; place-content: center; height: 90vh; margin: 0; text-align: center;
      font: 16px system-ui, sans-serif; color: #a8a8a4; background: #191919 }
    h1 { margin: 0; color: #ececea }
  </style>
  <h1>${title}</h1>
  <p>${message}</p>
</html>`
}
