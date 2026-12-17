import { ErrorBoundary } from './components/common/ErrorBoundary'
import { AuthProvider } from './hooks/AuthContext'
import { AppRouter } from './routes/AppRouter'
import { I18nProvider } from './i18n'
import { startOfflineSync } from './services/offline/syncManager'
import { useEffect } from 'react'

function OfflineSyncLifecycle({ children }: { children: React.ReactNode }) {
  useEffect(() => startOfflineSync(), [])
  return children
}

export default function App() {
  return <ErrorBoundary><I18nProvider><OfflineSyncLifecycle><AuthProvider><AppRouter /></AuthProvider></OfflineSyncLifecycle></I18nProvider></ErrorBoundary>
}
