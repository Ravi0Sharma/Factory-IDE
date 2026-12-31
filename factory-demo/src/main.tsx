import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles.css'
import { loadDataset } from './data/source'
import { installDesktopLinks } from './lib/desktop'

installDesktopLinks()

// Data modules read the Rust-generated dataset when they are first imported, so load it before the app.
const root = createRoot(document.getElementById('root')!)
loadDataset()
  .then(() => import('./App'))
  .then(({ default: App }) => root.render(<StrictMode><App /></StrictMode>))
  .catch((error: unknown) => root.render(
    <p style={{ padding: 24, fontFamily: 'system-ui' }}>The factory data could not be loaded: {String(error)}</p>,
  ))
