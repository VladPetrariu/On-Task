// Connects the app in your browser to Firebase, and handles signing in and out.

import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as endSession,
  type User,
} from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  waitForPendingWrites,
} from 'firebase/firestore'

export type { User }

const env = import.meta.env

if (!env.VITE_FIREBASE_API_KEY) {
  throw new Error('No Firebase settings found. Copy .env.example to .env.local and fill it in.')
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
})

const auth = getAuth(app)

// Keeps a copy of your tasks on the device, so the app opens and saves without
// a connection and catches up later.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (env.VITE_USE_EMULATORS) {
  connectAuthEmulator(auth, location.origin, { disableWarnings: true }) // see vite.config.ts
  connectFirestoreEmulator(db, 'localhost', 8085)
}

// Firestore stops when you leave the page. If you press Back, the browser may bring
// the page back exactly as it was, and on iPhones every change you then make is lost
// without any error. Reloading starts everything again.
addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})

/** Reports who is signed in. Null means nobody. */
export function watchUser(onUser: (user: User | null) => void): () => void {
  let wasSignedIn = false
  return onAuthStateChanged(auth, async (user) => {
    // Signing out in one tab signs out every tab. Reload so none keeps old tasks open.
    if (wasSignedIn && !user) return location.reload()
    wasSignedIn = user !== null
    if (user) sessionStorage.removeItem(WENT_TO_GOOGLE) // it worked, so there's nothing to report
    else await forgetTasks()
    onUser(user)
  })
}

export async function signIn(): Promise<void> {
  const google = new GoogleAuthProvider()

  // Phones and the installed app can't reliably open a second window, so there
  // the whole page goes to Google and comes back.
  if (matchMedia('(pointer: coarse), (display-mode: standalone)').matches) return goToGoogle(google)

  try {
    await signInWithPopup(auth, google)
  } catch (error) {
    if (errorCode(error) !== 'auth/popup-blocked') throw error
    await goToGoogle(google)
  }
}

const WENT_TO_GOOGLE = 'on-task:went-to-google'

/** Whether you're at Google's page, or back from it and still being signed in. */
export function isAwayAtGoogle(): boolean {
  return sessionStorage.getItem(WENT_TO_GOOGLE) !== null
}

async function goToGoogle(google: GoogleAuthProvider): Promise<void> {
  sessionStorage.setItem(WENT_TO_GOOGLE, 'yes')
  await signInWithRedirect(auth, google)
}

/** Call while signed out. Fails if you just came back from Google's page and it didn't work. */
export async function checkReturn(): Promise<void> {
  const wentToGoogle = sessionStorage.getItem(WENT_TO_GOOGLE)
  sessionStorage.removeItem(WENT_TO_GOOGLE)
  await getRedirectResult(auth)
  if (wentToGoogle) throw new Error('Came back from Google without signing in')
}

/** Whether every change made on this device has reached the server. */
export async function isSynced(): Promise<boolean> {
  const gaveUp = new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000))
  return Promise.race([waitForPendingWrites(db).then(() => true), gaveUp])
}

const FORGET_TASKS = 'on-task:forget-tasks'

/** Signs out and removes the copy of your tasks from this device. */
export async function signOut(): Promise<void> {
  localStorage.setItem(FORGET_TASKS, 'yes')
  await endSession(auth)
}

// Firestore only allows this before it's used, so it runs on the reload after
// signing out. It's skipped if a session ends any other way, because the copy
// may hold changes that haven't reached the server yet.
async function forgetTasks(): Promise<void> {
  if (!localStorage.getItem(FORGET_TASKS)) return
  try {
    await clearIndexedDbPersistence(db)
    localStorage.removeItem(FORGET_TASKS)
  } catch {
    // Another open tab is still using the copy. The next visit tries again.
  }
}

/**
 * Gives your sign-in to the command-line tool waiting at this address. It's sent
 * as a form because, unlike a link, that keeps it out of your browsing history.
 */
export function handOver(user: User, tool: string): void {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = tool
  const field = document.createElement('input')
  field.type = 'hidden'
  field.name = 'refreshToken'
  field.value = user.refreshToken
  form.append(field)
  document.body.append(form)
  form.submit()
}

export function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : ''
}
