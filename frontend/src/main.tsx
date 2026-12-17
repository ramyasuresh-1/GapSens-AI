import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import { initializeOfflineDatabase } from './services/offline/database'

registerSW({ immediate: true })

async function startApplication() {
  try {
    await initializeOfflineDatabase()
  } catch (error) {
    console.warn('Offline storage is unavailable; continuing without local persistence.', error)
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode><App /></StrictMode>,
  )
}

void startApplication()
