import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

if (
  typeof window !== 'undefined' &&
  (window as unknown as { mulsaDesktop?: { isElectron?: boolean } }).mulsaDesktop
    ?.isElectron
) {
  document.body.classList.add('is-electron')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
