import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles.css'
import App from './App'
import { inAgentIde } from './api/host'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{inAgentIde() ? <App /> : <p className="p-6">These pages show a project's own runs and factory. Open them from AgentIde.</p>}</StrictMode>,
)
