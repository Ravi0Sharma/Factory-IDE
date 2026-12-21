## Work in progress

AgentIde is a chat-based desktop IDE for Claude Code and Codex. You describe a task in the chat and follow it on the Board. Each project folder has its own workflows, **Factory Lines**, which you edit as a list or as a graph.

## Board

![The Board with tasks in the Ready column](docs/images/board.png)

The Board shows a project's tasks in five columns: **Intake**, **Triage**, **In Progress**, **Review** and **Ready**. Each card shows the task ID, title, type, priority and when it was last updated. Use **+ Task** to add a task, search the board, or open a card to continue the work in chat. **Factory** opens the project's Factory Line.

## Factory Line

![The Factory panel with paths, workflow and station list](docs/images/factory-line.png)

The Factory panel sets up how a project's tasks are run. It is saved in `.agentide/factory.json` in the project folder.

- **Project preset** fills in a starting point for the project type.
- **Paths** map files to risk levels and add the matching checks. Files that no path covers always count as High.
- **Workflow** sets the run mode, the risk level from which Review runs, and checks and budgets.
- **Station list** shows the stations in order, from Triage, Plan and Build through Blast radius and Verify to Review, a human decision at High risk, and Ready. **Edit graph** shows the same line as a graph.

## From idea to Ready

| Step | What happens? |
|---|---|
| **Intake → Triage** | Beads collects tasks and dependencies. Triage clarifies the goal, which files may be changed and how the result will be verified. |
| **Plan → Build** | Plan breaks the work into milestones. Build carries out one milestone at a time within approved limits. |
| **Blast Radius → Verify** | The engine works out which parts of the app are affected and selects tests. When in doubt, the highest risk level applies. |
| **Review → Ready** | A separate agent reviews knock-on effects when needed. Ready requires passing checks and, at high risk, a human decision as well. |

## How AgentIde steers the work

- **Context Engineering** protects the context window. Context Map pulls in the relevant rules, skills and decisions. The app prepares a handoff at 40 % and switches sessions at 50 %, or earlier if the next step requires it. On a role change, the new session receives the goal, progress, test results and next step.
- **Harness Engineering** controls tools, write permissions and budgets. Repeated failures without progress pause the work. Time spent and number of attempts carry over at handoff.
- **Graph Engineering** connects the stations. Graphify shows the code's dependencies. The run graph decides whether the task moves on, goes back to Build or waits for you.
- **Context Lake** collects reviewed decisions and lessons learned in Obsidian. **rtk** shortens terminal output. **tmux** can be used separately for long-running terminal sessions.

## Skills on demand

| Area | Skills |
|---|---|
| Context and decisions | `principle-guard-the-context-window` limits the input. `show-me-your-work` documents key decisions and results. |
| Verification | `create-verification-skill` creates checks for real user flows. `maintain-verification-skill` keeps them up to date. |
| Code and review | `tdd` is optional in Build. `blast-radius` hunts for knock-on bugs and `interrogate` challenges design decisions. |
| Improvement | `reflect` suggests changes, `automate-me` captures recurring ways of working and `principle-encode-lessons-in-structure` turns lessons into tests or rules. |
| Code care and documentation | `no-comments` reviews comments on request. `unslop`, Humanizer and avoid-ai-writing review the language of text. Diagram Design visualizes the architecture. |

**SkillSpector** reviews imported skills before they are activated. With **evals** you compare the same task with and without a skill before it becomes the default.

## Three run modes

- **Assisted** – you approve every station change.
- **Factory** (default) – you start a task. The app keeps going until it is done or needs your decision.
- **Autonomous** – the app pulls approved tasks from the queue, within the same permissions and risk requirements.

## Running the app

The desktop app is a Rust executable built with Tauri 2. Run every command from `desktop/`.

| Task | Command |
|---|---|
| Start in development | `npm start` |
| Smoke test with a disposable profile | `npm run smoke` |
| Build `AgentIde.app` | `npm run pack` (output in `src-tauri/target/release/bundle/macos/`) |
| Tests | `npm test`, or `npm run test:all` to include formatting and clippy |

The app keeps its data in `~/Library/Application Support/AgentIde Rust`. Set `AGENTIDE_USER_DATA` to use another folder.

### Importing an older profile

Quit the older Electron app, then copy its data into a new profile:

```sh
npm start -- -- --import-profile "$HOME/Library/Application Support/AgentIde"
```

The import copies only app data (`ide.json`, steps, chats, Factory, skills, Context Lake and the default memory vault). It leaves out browser caches, project folders and any external Obsidian vault, and never changes the source profile. It stops if the old app is still running or if the new profile already exists. Every JSON file is checked and the copy is moved into place only once it is complete.
