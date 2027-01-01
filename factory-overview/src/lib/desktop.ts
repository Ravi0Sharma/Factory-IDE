// The desktop build runs as a same-origin frame inside the AgentIde window, so it routes on the hash.
export const IN_DESKTOP = import.meta.env.MODE === 'desktop'
