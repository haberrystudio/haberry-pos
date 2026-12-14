import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/base.css'
import './styles/app.css'
import { PRINT_CSS } from './lib/print'

// The paper stylesheet is the single source of truth: the preview on screen and
// the document handed to the printer are styled by the same string, so they
// cannot drift apart.
const paperStyles = document.createElement('style')
paperStyles.id = 'paper-styles'
paperStyles.textContent = PRINT_CSS
document.head.appendChild(paperStyles)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
