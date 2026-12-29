// Desktop mode: the demo is built into the AgentIde Tauri renderer (`vite build --mode desktop`).
// There it runs from a file-like URL, so routing uses the hash and internal <a href="/..."> links are rerouted.
export const IN_DESKTOP = import.meta.env.MODE === 'desktop'

// A URL for an app path that works in both the web and desktop builds.
export function appUrl(path: string): string {
  return IN_DESKTOP ? `${window.location.origin}${window.location.pathname}#${path}` : `${window.location.origin}${path}`
}

export function goTo(path: string) {
  if (IN_DESKTOP) window.location.hash = path
  else window.location.assign(path)
}

// Back to the AgentIde main window (the renderer's index.html one level up).
export const AGENTIDE_HOME = '../index.html'

// Internal links (also target="_blank" demo destinations) stay inside the window in desktop mode.
export function installDesktopLinks() {
  if (!IN_DESKTOP) return
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as Element | null)?.closest?.('a[href]')
    const href = a?.getAttribute('href')
    if (!href || !href.startsWith('/') || href.startsWith('//')) return
    e.preventDefault()
    window.location.hash = href
  }, true)
}

// Opens a demo destination page: a new tab on the web, the same window inside AgentIde.
export function openDemoPage(path: string) {
  if (IN_DESKTOP) goTo(path)
  else window.open(path, '_blank')
}
