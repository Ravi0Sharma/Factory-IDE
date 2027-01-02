# Testing AgentIde

Tests passing is the start. A change is proved when someone has used the part that changed, and there is a picture or output to open.

## Checks

Run from `desktop/`. Independent ones can run at the same time.

| Command | Covers |
|---|---|
| `npm run fmt:rust`, `npm run check:rust` | Formatting and lints in the Rust core. Warnings are errors. |
| `npm test` | The Rust core: chats, runs, landing a change, memory, skills, Beads. |
| `npm run lint` | The window (`desktop/renderer`) and the pages: misspelled names, unused code, import cycles, and shared code that imports a page. Shows known warnings and passes. |
| `npm run typecheck:overview`, `npm run test:overview` | Home, Runs, Dependencies, Metrics and Factory. |
| `npm run smoke` | Opens the real window in an empty profile and walks through every page. With `$AGENTIDE_PROOF` set it saves pictures there. |

Needs Rust and Node, and `npm ci` in `factory-overview/`. Beads (`bd`) and Graphify are optional, and tests that need them are skipped without them.

## Use the app yourself

`node scripts/drive.mjs --help` in `desktop/` lists everything. The app gets its own empty profile and a demo project.

```sh
node scripts/drive.mjs doctor            # anything missing?
node scripts/drive.mjs start             # builds and opens the app
node scripts/drive.mjs click Factory
node scripts/drive.mjs wait "Blast radius"
node scripts/drive.mjs snapshot          # what is on screen, with refs such as e12
node scripts/drive.mjs screenshot "${AGENTIDE_PROOF:-/tmp}/factory.png"
node scripts/drive.mjs stop              # always, also after a failure
```

- `"errors"` in an answer means the page logged an error. That is a finding, even if everything looks right.
- Approving the rules opens a native dialog. Run `dialog yes` before the click.
- Do not send messages in chats. They go to a real agent and cost money. To test what happens around an agent, put a small script named `codex` first in `PATH` before `start`, as in `desktop/src-tauri/tests/factory_flow.rs`.

## Where things are

| Feature | How to get there | Code | Try |
|---|---|---|---|
| Home | Sidebar, Home | `factory-overview/src/pages/home` | An empty project, one decision, several with `L`. Keys `Y` `N` `L` must not work while typing. |
| Decision card | Home or a run that needs you | `components/decision.tsx`, `lib/decisions.ts` | Double-click yes. Change a project file first, then say yes. |
| Runs and a run | Sidebar, Runs | `pages/runs`, core `factory/runs.rs` | Search without matches, a run whose chat was deleted. |
| Contract | A chat, Contract | `desktop/renderer/factory-task.js` | Empty fields, a path with `..`, a measure without a value. |
| Run engine | Approve a contract | core `factory/mod.rs`, `run.rs` | Stop in the middle, restart the app in the middle. |
| Copies and landing | Say yes to a change | core `factory/workspace.rs` | Uncommitted changes in the same file, the project moved on, a commit hook that says no. |
| Checks and sandbox | The Verify station | core `factory/verify.rs` | A check that hangs, writes outside its copy or prints nothing. |
| Factory page | Sidebar, Factory | `pages/blueprint`, core `factory/config.rs` | Invalid numbers, a removed check, Try before Approve. |
| Board and tasks | Sidebar, Board | `desktop/renderer/board.js`, core `beads.rs` | A blocked task, moving a card that belongs to a run. |
| Chats | New chat | `desktop/renderer/app.js`, core `chat/` | Two chats at once, Stop, a long reply. |
| Ask AgentIde | Top of the sidebar | core `assistant.rs` | It must not be able to change anything by itself. |
| Memory and suggested guards | Settings, Memory, and Home | core `memory.rs` | The same error in three runs, a declined suggestion. |
| Skills | Settings, Skills | core `skills.rs` | Approve, change the file, approve again. |
| Dependencies | Sidebar, Dependencies | `pages/dependencies`, core `integrations.rs` | Without Graphify, and with a changed file. |
| Metrics | Sidebar, Metrics | `pages/metrics` | No runs, one run, a period without runs. |

## What a good proof looks like

- A picture of the result in the window, not of the code.
- For a fixed bug: the same steps before and after.
- For something faster or smaller: a check that prints `agentide-measure 0.8`, chosen as the measure in the contract.

Save it in `$AGENTIDE_PROOF`. AgentIde shows it next to the decision.
