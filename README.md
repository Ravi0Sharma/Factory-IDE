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
| **Dependencies** | Which folders and files use which, kept up to date. Changed files and the files that use them are marked. |
| **Metrics** | Ready first try, held up, cost per ready run and time per station, compared with the period before. |
| **Factory** | The pipeline as a diagram. Edit stations, rules and checks, try them on files, then approve them. |

**Ask AgentIde**, at the top of the sidebar, is a chat that sees every project: runs, tasks, chats, code and what waits for you. It reads and answers, and links to the run or chat it talks about. When it suggests a task you get a card with three choices:

- **Create and start agent** creates the task and starts Build on it, with your permission mode. In a project with an approved factory the agent starts in Triage, because Build needs a contract there.
- **Create task** only puts it on the Board. Tasks need Beads in that project.
- **No** declines it.

What it reads goes to the model of the agent you use, as in other chats. With Claude Code it only has tools for reading, in your project folders and AgentIde's saved chats. Codex runs in its read-only sandbox.

The panel next to a chat shows its run, task, other chats, skills and context. **Settings** holds the app's agents and permissions, and the project's skills, memory, tasks and shell output.

Cards that belong to a factory run move with the run. Other cards can be dragged. Blocked, deferred and scrapped tasks are under **Off the board**.

## The steps

| Step | What happens |
|---|---|
| **Intake → Triage** | Beads collects tasks. Triage sets the goal, allowed files and how to verify. |
| **Plan → Build** | Plan splits the work into milestones. Build does one at a time. |
| **Blast Radius → Verify** | Finds affected parts and picks tests. Lint, format and type checks run before the tests. When in doubt, the highest risk applies. |
| **Review → Ready** | A separate agent reviews when needed, and always before you have to approve. Ready requires passing checks, and a human decision at High risk. |

### Who reviews

| Role | Looks for | Fits when |
|---|---|---|
| **Reviewer** | Unmet criteria, broken callers, missing cases | The rules ask for it, or you have to approve |
| **Security** | Secrets, permissions, unsafe input, new dependencies | The change touches sign-in, secrets, payments, dependencies or file permissions |
| **Tests** | Changed behavior that no test would catch | A changed file has no test that imports it |

Fixed rules pick the roles from what actually changed, without asking a model. At High risk they join by themselves, up to two roles per run. Otherwise the decision card suggests them and you choose. You can also add them in the contract. Each role starts in a fresh session and gets its own throwaway copy of the change, so it runs the product and the checks itself instead of trusting Build. Together they give one answer, so Build gets one list to fix. Reviews have their own token limit under **Factory → Rules**, and **Metrics** shows what each role finds and costs.

## A run works in its own copy

Build gets real tools: it edits files, runs commands and starts the product. It does that in a copy of the project, and nothing in the project changes before you say yes.

- **Kept inside.** On macOS a sandbox lets Claude Code and Gemini CLI write only in the copy and their own session folders, and keeps them from reading keys such as `~/.ssh`. Codex brings its own sandbox. They can use the network. Checks run in a second copy with the same limits. On other systems Claude Code and Gemini CLI only read, and AgentIde applies their text edits.
- **Within the contract.** Files the contract does not allow are put back, and the run names them.
- **Proof.** Pictures and text that an agent, a reviewer or a check saves in `$AGENTIDE_PROOF` are shown next to the decision.
- **Measured.** A contract can ask for a number, such as at most 1. A check prints `agentide-measure 0.8`, and runs before and after Build. Passing tests are then not enough.
- **Your yes puts it in.** The change becomes one commit with only its own files, on the branch you have checked out. Nothing is pushed. If those files already had changes of yours, or Git says no, the files are put in without a commit and the run says why.
- **If the project has moved on**, the new files are taken in and everything is checked again. If the same lines changed, Build gets to put them together and you are asked again.

The token limit counts what is new in each turn, not what is read from the cache.

## After Ready

AgentIde reads Git to find the commit a run ended up in, and then follows the change for 7 days:

- **Held up** – nothing happened to it.
- **Reworked** – the run was reopened, the commit was reverted, or at least half of its files changed again.
- **Pending** – it is not committed yet, or the 7 days have not passed.

## What the factory learns

- **Earlier runs:** Plan and Build are told about earlier runs on the same files that failed, stopped or were sent back.
- **Lessons:** with automatic memory on, a run that had problems becomes one short note. Agents only see it after you approve it.
- **Guards:** when the same check error shows up in three runs, or two runs on the same file are sent back, Home suggests a change that stops it: a type, a lint rule or a test. Yes writes a contract for you to approve. No puts it away for good.
- **Changed files:** an approved note is flagged when its files have changed since.
- **What runs used:** every run lists the notes and skills it was given, and Metrics compares runs with and without them.

## How AgentIde steers the work

- **Context Engineering** pulls in relevant rules, skills and decisions. Handoff is prepared at 40 % and the session switches at 50 %.
- **Harness Engineering** controls tools, write access and budgets. Repeated failures pause the work.
- **Graph Engineering** connects the stations. The app finds which files import a change in JavaScript, TypeScript, Rust and Python, and the run graph picks the next step.

## Code

`desktop/src-tauri` is the Rust core and `desktop/renderer` the window. Home, Runs, Dependencies, Metrics and Factory are a React app in `factory-overview/`, which `npm start` in `desktop/` builds and shows in a frame. They read the same project data as the Board.

[TESTING.md](TESTING.md) says how to check a change and where each feature is. `node scripts/drive.mjs --help` in `desktop/` starts the app in an empty profile, clicks, types and takes pictures, which is how agents test it. AgentIde's own rules are in `.agentide/factory.json`, so it can be built in itself: open this folder and approve them under **Factory**.

The generated demo data those pages used to show is saved in [docs/synthetic-data.md](docs/synthetic-data.md).

## Tools

- **Beads** – task tracker with dependencies, feeds the Board.
- **Obsidian** – stores decisions and lessons in the Context Lake.
- **tmux** – runs the terminal sessions.
- **rtk** – shortens terminal output.
- **Graphify** (optional) – shows how code is connected. Install it with `uv tool install graphifyy`. The graph is then built when a project is opened, locally and without a model, in `graphify-out/`, which stays out of Git. It follows the code after chat turns and factory builds, and while the **Dependencies** page is open. That page shows which folders and files use which, what has changed since the last commit and which files use something that changed. Without a graph, agents use plain search.

## Checks before skills

What a program can decide is a check in `factory.json`. A new factory picks up the `lint`, `typecheck`, `check`, `fmt` and `format` scripts in `package.json`, as long as they end by themselves and change no files. A skill only describes a way of working.

## Starter skills

Add these under **Settings → Skills → Starter skills**. Each one is an inactive draft until you have reviewed and approved it.

| Skill | Step | Does |
|---|---|---|
| **Grill me** | Triage | Asks until the plan has no open decisions. |
| **Ponytail** | Build | Makes the smallest change that solves the whole task. |
| **Root cause** | Build | Finds the cause before it proposes a fix. |
| **TDD** | Build | Writes a failing test before the fix. |
| **Frontend design** | Build | Makes deliberate design choices for user interfaces. |
| **Blast radius** | Review, medium and high risk | Looks for what breaks outside the diff. |
| **Caveman** | Chat without a step | Gives short replies and keeps the facts. |
| **Verification guide** | Chat without a step | Writes the `TESTING.md` that Verify and Review read. |
| **Eval interview** | Chat without a step | Asks what "better" means and writes eval tasks. |
| **Unslop** | Chat without a step | Removes AI patterns from text. |

Sources and licenses are in [NOTICE.txt](desktop/src-tauri/starters/NOTICE.txt).

## Skills on demand

Import these yourself when you need them.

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
| **Decision** on a run, with its risk, checks, proof and what each role said | `Y` yes, `N` no, `A` ask the suggested role first, `L` later |
| **Question** from an agent | `1`–`9` pick an option, `R` other answer, `O` open chat, `L` later |
| **Needs your hands**, something only you can do | `Y` done, `R` other answer, `O` open chat, `L` later |
| **New reply** or an error | `Y` got it, `R` reply, `O` open chat, `L` later |
| **Something that keeps coming back** | `Y` write a contract that stops it, `N` no, `L` later |

Replies count as read when you open the chat. Questions stay until you answer or dismiss them. Agents ask by ending a reply with an `[[ask]]` or `[[todo]]` block, which AgentIde tells them about. Stations in a run report through the run instead.

For decisions:

- **Yes** to a change applies only to the version you were shown. If the files change first, it has to be verified again.
- **No** asks what should change and sends the run back to Build. It does not use up automatic repairs.
- **Later** moves a card last until you leave Home.

## Run modes

- **Assisted** – you approve every step.
- **Factory** (default) – runs until done or a decision is needed.
- **Autonomous** – pulls approved tasks from the queue, and waits for your yes before anything goes into the project. The queue pauses after two failures in a row, or when a check cannot run.

Under **Factory → Rules** you choose how many runs may work at the same time, up to three, and whether an approved task starts the queue by itself.
