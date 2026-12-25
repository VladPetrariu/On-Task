import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

// Google sign-in is only set up for the firebaseapp.com address, so visitors to
// the identical web.app address are sent there.
if (location.hostname.endsWith('.web.app')) {
  location.replace(location.href.replace('.web.app', '.firebaseapp.com'))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
