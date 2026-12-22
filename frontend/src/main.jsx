import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles/index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { ToastProvider } from './state/ToastContext'
import { StructureProvider } from './state/StructureContext'
import { AnalysisProvider } from './state/AnalysisContext'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <StructureProvider>
          <AnalysisProvider>
            <App />
          </AnalysisProvider>
        </StructureProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
