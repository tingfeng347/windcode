import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme/globals.css'
import { ErrorBoundary } from '@/components/layout/ErrorBoundary'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
