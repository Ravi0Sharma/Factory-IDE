# Factory-IDE

**A desktop IDE that runs coding agents as a software factory.** Claude Code, Codex and Gemini CLI plan, build, test and review each task in a pipeline you can see and edit. Nothing enters your project until you say yes.

`Rust` · `Tauri` · `React` · `TypeScript` · `Knowledge graph` · `Multi-agent orchestration` · `Context engineering` · `Human-in-the-loop`

![The factory: a graph of stations from Triage to Ready, with repair loops back to Build](docs/images/factory.png)

## Highlights

- **Agent pipeline as a graph.** Triage, Plan, Build, Blast radius, Verify, Review, Ready. Failed checks and reviews loop back to Build, with a limit.
- **Code knowledge graph.** Agents ask it what depends on a file instead of reading the whole codebase. It is built locally, without a model.
- **Blast radius analysis.** The app follows imports in JavaScript, TypeScript, Rust and Python to pick the tests and set the risk.
- **Sandboxed runs.** Every task is built in its own copy of the project. Your yes turns it into one commit.
- **Multi-agent review.** Reviewer, Security and Tests start in fresh sessions. Fixed rules pick them from what changed.
- **Context engineering.** Rules, skills and decisions are loaded when needed, and a session hands over before its context fills up.
- **Agent memory.** Lessons from earlier runs reach new ones after you approve them. Errors that keep coming back become suggested guards.

## Knowledge graph

See what a change touches before it lands. Filled dots are changed files, rings are files that use them.

![Dependencies: one file, what uses it and what it uses, with changed files marked](docs/images/dependencies.png)

## Board

Every task and run by stage, backed by the [Beads](https://github.com/gastownhall/beads) issue tracker.

![The Board with tasks from Intake to Ready](docs/images/board.png)

## Run it

Needs Rust, Node and at least one agent CLI. Beads (`bd`) and Graphify (`uv tool install graphifyy`) are optional and turn on the Board's tasks and the knowledge graph. The sandbox for Claude Code and Gemini CLI needs macOS.

```sh
npm ci --prefix factory-overview
cd desktop && npm start
```

## Code

| Part | Built with |
|---|---|
| `desktop/src-tauri` | Rust core: agents, run engine, sandbox, memory |
| `desktop/renderer` | The window: chats and Board, in plain JavaScript |
| `factory-overview` | React and TypeScript: Home, Runs, Dependencies, Metrics, Factory |

The project is built with its own factory rules, in [`.agentide/factory.json`](.agentide/factory.json). Read more in the [guide](docs/guide.md) and [how it is tested](TESTING.md).

Work in progress.
