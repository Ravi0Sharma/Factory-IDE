// Desktop mode: the factory overview is built into the AgentIde Tauri renderer (`vite build --mode desktop`).
// There it runs from a file-like URL, so routing uses the hash and internal <a href="/..."> links are rerouted.
export const IN_DESKTOP = import.meta.env.MODE === 'desktop'

type TauriBridge = { core: { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> } }
type TauriWindow = { __TAURI__?: TauriBridge }

// The AgentIde window's Tauri bridge. Shown as a workspace view, the factory overview is a same-origin frame of that
// window, so the bridge is usually the parent's.
export function tauriBridge(): TauriBridge {
  const tauri = (window as unknown as TauriWindow).__TAURI__ ?? (window.parent as unknown as TauriWindow).__TAURI__
  if (!tauri) throw new Error('Open the factory from AgentIde.')
  return tauri
}

// A URL for an app path that works in both the web and desktop builds.
export function appUrl(path: string): string {
  return IN_DESKTOP ? `${window.location.origin}${window.location.pathname}#${path}` : `${window.location.origin}${path}`
}

export function goTo(path: string) {
  if (IN_DESKTOP) window.location.hash = path
  else window.location.assign(path)
}

// Internal links (also target="_blank" destinations) stay inside the window in desktop mode.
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
