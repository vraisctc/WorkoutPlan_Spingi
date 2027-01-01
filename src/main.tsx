import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/600-italic.css'
import '@fontsource/barlow-condensed/700-italic.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import './index.css'
import { AuthProvider } from './lib/auth'
import { I18nProvider } from './lib/i18n'
import { loadLibrary } from './lib/exercises'
import { cachedCustomExercises, cachedWorkouts } from './lib/repo'
import { installTapHaptics } from './lib/haptics'

registerSW({ immediate: true })
installTapHaptics()

const qc = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: (n) => navigator.onLine && n < 2, networkMode: 'always' },
    mutations: { networkMode: 'always' },
  },
})

// Start the library download before any screen asks for it.
qc.prefetchQuery({ queryKey: ['library'], queryFn: loadLibrary, staleTime: Infinity })

// Seed screens with what this device already has (stale, so it refreshes from the server at once).
async function seed() {
  try {
    const [workouts, custom] = await Promise.all([cachedWorkouts(), cachedCustomExercises()])
    if (workouts.length) qc.setQueryData(['workouts'], workouts, { updatedAt: 0 })
    if (custom.length) qc.setQueryData(['custom-exercises'], custom, { updatedAt: 0 })
  } catch {
    /* first run or storage blocked: nothing to seed */
  }
}

void seed().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <I18nProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </I18nProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  ),
)
