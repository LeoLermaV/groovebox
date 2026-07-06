import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './components/App'
import { useStore, AUTOSAVE_KEY } from './state/store'
import './index.css'

let autosaveTimer: ReturnType<typeof setTimeout> | null = null
useStore.subscribe((state, prev) => {
  if (state.project === prev.project) return
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(state.project))
    } catch {
      // Storage full or unavailable — skip this autosave.
    }
  }, 1000)
})

if (import.meta.env.DEV) {
  void import('tone').then((Tone) => {
    void import('./audio/engine').then(({ engine }) => {
      ;(window as unknown as Record<string, unknown>).__gb = { useStore, engine, Tone }
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
