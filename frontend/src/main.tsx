import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ToastProvider } from './components/Toast.tsx'
import { enableMotion } from './hooks/useScrollReveal'

// Marks the document as able to animate. Until this runs, nothing is hidden
// waiting to be revealed -- so a failed bundle leaves a readable page rather
// than a blank one. It is a no-op when the user has asked for reduced motion.
enableMotion()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
)
