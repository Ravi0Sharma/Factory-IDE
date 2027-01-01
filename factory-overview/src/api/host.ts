// The AgentIde window around this frame. `agentIde` is the same project API the Board and chats use (desktop/renderer/tauri.js),
// `agentIdeHost` is the navigation the desktop shell owns (desktop/renderer/app.js).
type Api = Record<string, (...args: unknown[]) => Promise<unknown>>
type Host = {
  project: () => string | null
  pageChanged: (path: string) => void
  openChat: (id: string) => void
  askAbout: (text: string) => void
  newTask: () => void
  openBoard: () => void
  settingsChanged: () => void
  markdown: (text: string) => DocumentFragment
}
type HostWindow = Window & { agentIde?: Api; agentIdeHost?: Host }

const shell = () => window.parent as HostWindow
export const inAgentIde = () => window.parent !== window && !!shell().agentIde && !!shell().agentIdeHost

export function host(): Host {
  const found = shell().agentIdeHost
  if (!found) throw new Error('Open this page from AgentIde.')
  return found
}

// Calls a project method; the bridge reports failures as `{ error }`.
export async function call<T>(method: string, project: string, ...args: unknown[]): Promise<T> {
  const api = shell().agentIde
  if (!api?.[method]) throw new Error('Open this page from AgentIde.')
  const result = await api[method](project, ...args)
  const error = (result as { error?: unknown } | null)?.error
  if (error) throw new Error(String(error))
  return result as T
}

// The shell fires `agentide-change` when the project, a chat, a task or the factory changes.
export function onChange(listener: () => void) {
  const target = window.parent
  target.addEventListener('agentide-change', listener)
  return () => target.removeEventListener('agentide-change', listener)
}
