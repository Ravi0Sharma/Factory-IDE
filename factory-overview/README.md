# Project pages

Home, Runs, Metrics and Factory for the open project. The desktop app shows them in a frame and owns the navigation: its sidebar sets the frame's hash (`#/home`, `#/runs`, `#/runs/<id>`, `#/metrics`, `#/factory`).

## Data

Everything is real data from the open project, read through the window around the frame (`src/api/host.ts`):

- **`window.agentIde`** is the project API the Board and chats use. Runs come from `listRuns` (`desktop/src-tauri/src/factory/runs.rs`).
- **`window.agentIdeHost`** opens chats, the Board and the new task dialog, and is told when the page or settings change (`desktop/renderer/app.js`).
- The window fires **`agentide-change`** when the project, a chat, a task or the factory changes. All queries then reload.

The pages only work inside AgentIde. The demo data they used to show is in `docs/synthetic-data.md`.

## Commands

```
npm test               # vitest
npm run typecheck
npm run lint
npm run build:desktop  # builds into ../desktop/renderer/factory-overview
```

`npm start` in `desktop/` builds the pages and opens the app.
