## Work in progress

Factory-IDE is a Desktop IDE with Factory Lines and a task Board.

## How it fits together

- A **project** is one folder and has one **factory**: the pipeline in `.agentide/factory.json`.
- A **task** is a Beads issue. A **run** is the work on a task, or on a chat with an approved contract. A **chat** is the conversation in a run.

Each project has these pages in the sidebar:

| Page | Shows |
|---|---|
| **Home** | One thing at a time that needs you: a decision, a question or a new reply. Then runs that have paused, are moving or became ready this week. |
| **Board** | Runs and tasks by stage: Intake, Triage, Plan, Build, Verify, Review, Ready. |
| **Runs** | Every run with its stage, state, checks, changes and cost. |
| **Metrics** | Runs, time to ready, checks and cost, counted from the project's own runs. |
| **Factory** | The pipeline as a diagram. Edit stations, rules and checks, try them on files, then approve them. |

The panel next to a chat shows its run, task, other chats, skills and context. **Settings** holds the app's agents and permissions, and the project's skills, memory, tasks and shell output.

Cards that belong to a factory run move with the run. Other cards can be dragged. Blocked, deferred and scrapped tasks are under **Off the board**.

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

## Code

`desktop/src-tauri` is the Rust core and `desktop/renderer` the window. Home, Runs, Metrics and Factory are a React app in `factory-overview/`, which `npm start` in `desktop/` builds and shows in a frame. They read the same project data as the Board.

The generated demo data those pages used to show is saved in [docs/synthetic-data.md](docs/synthetic-data.md).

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

## What needs you

Home collects everything that waits for you in the project, from runs and from all chats. Answer by button or by key.

| Card | Keys |
|---|---|
| **Decision** on a run, with its risk, checks and the reviewer's verdict | `Y` yes, `N` no, `L` later |
| **Question** from an agent | `1`–`9` pick an option, `R` other answer, `O` open chat, `L` later |
| **Needs your hands**, something only you can do | `Y` done, `R` other answer, `O` open chat, `L` later |
| **New reply** or an error | `Y` got it, `R` reply, `O` open chat, `L` later |

Replies count as read when you open the chat. Questions stay until you answer or dismiss them. Agents ask by ending a reply with an `[[ask]]` or `[[todo]]` block, which AgentIde tells them about. Stations in a run report through the run instead.

For decisions:

- **Yes** to a change applies only to the version you were shown. If the files change first, it has to be verified again.
- **No** asks what should change and sends the run back to Build. It does not use up automatic repairs.
- **Later** moves a card last until you leave Home.

## Run modes

- **Assisted** – you approve every step.
- **Factory** (default) – runs until done or a decision is needed.
- **Autonomous** – pulls approved tasks from the queue.
