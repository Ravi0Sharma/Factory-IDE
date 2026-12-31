## Work in progress

Factory-IDE is a Desktop IDE with Factory Lines and a task Board.

## Board

![The Board with tasks in the Ready column](docs/images/board.png)

Tasks move through **Intake**, **Triage**, **In Progress**, **Review** and **Ready**. Open a card to continue in chat. **Factory** opens the project's Factory Line.

## Factory Line

![The Factory panel with paths, workflow and station list](docs/images/factory-line.png)

Saved in `.agentide/factory.json` in the project folder.

- **Project preset** gives a starting point.
- **Paths** set the risk level per file. Uncovered files count as High.
- **Workflow** sets run mode, when Review runs, checks and budgets.
- **Station list** shows the stations in order. **Edit graph** shows them as a graph.

## The steps

| Step | What happens |
|---|---|
| **Intake → Triage** | Beads collects tasks. Triage sets the goal, allowed files and how to verify. |
| **Plan → Build** | Plan splits the work into milestones. Build does one at a time. |
| **Blast Radius → Verify** | Finds affected parts and picks tests. When in doubt, the highest risk applies. |
| **Review → Ready** | A separate agent reviews when needed. Ready requires passing checks, and a human decision at High risk. |

## How AgentIde steers the work

- **Context Engineering** pulls in relevant rules, skills and decisions. Handoff is prepared at 40 % and the session switches at 50 %.
- **Harness Engineering** controls tools, write access and budgets. Repeated failures pause the work.
- **Graph Engineering** connects the stations. Graphify maps code dependencies and the run graph picks the next step.

## Factory overview

**Factory overview** in the project sidebar, or the factory icon in the title bar, opens the view-only AgentIde factory in the workspace, next to the Board and chats: Blueprint, Runs, Metrics, Workers, Automations, Scorers, Self-improvement, Benchmarks and settings, with generated data. The source is in `factory-overview/` (React + Vite). `npm start` in `desktop/` builds it into `desktop/renderer/factory-overview/`. Run `npm run dev` in `factory-overview/` to work on it in a browser.

## Tools

- **Beads** – task tracker with dependencies, feeds the Board.
- **Obsidian** – stores decisions and lessons in the Context Lake.
- **tmux** – runs the terminal sessions.
- **rtk** – shortens terminal output.

## Skills on demand

| Area | Skills |
|---|---|
| Context | `principle-guard-the-context-window`, `show-me-your-work` |
| Verification | `create-verification-skill`, `maintain-verification-skill` |
| Code and review | `tdd`, `blast-radius`, `interrogate` |
| Improvement | `reflect`, `automate-me`, `principle-encode-lessons-in-structure` |
| Text and docs | `no-comments`, `unslop`, Humanizer, avoid-ai-writing, Diagram Design |

**SkillSpector** checks imported skills before use. **Evals** compare a task with and without a skill.

## Run modes

- **Assisted** – you approve every step.
- **Factory** (default) – runs until done or a decision is needed.
- **Autonomous** – pulls approved tasks from the queue.
