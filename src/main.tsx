import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { reloadForUpdates } from './lib/updates.ts'
import './styles.css'

// Google sign-in is only set up for the firebaseapp.com address, so visitors to
// the identical web.app address are sent there.
if (location.hostname.endsWith('.web.app')) {
  location.replace(location.href.replace('.web.app', '.firebaseapp.com'))
}

reloadForUpdates()

// Tells the styles whether you're finding your way with a mouse or finger, or with the Tab key.
const setPointing = (isPointing: boolean) => document.documentElement.toggleAttribute('data-pointing', isPointing)
addEventListener('pointerdown', () => setPointing(true), { capture: true })
addEventListener('keydown', ({ key }) => key === 'Tab' && setPointing(false), { capture: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
