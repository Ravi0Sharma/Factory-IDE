---
name: Verification guide
description: Write TESTING.md, which tells agents how to start the real app and prove that it works. Use when a project lacks one or it is out of date
license: MIT, Copyright (c) 2026 Lauren Tan, adapted for AgentIde
version: cursor/plugins pstack@6806285baa69 create-verification-skill
---

# Verification guide

A project needs a scripted way to drive the real app and prove behavior. Write it to `TESTING.md` in the project root. AgentIde hands that file to Verify and Review. Its reader is an agent that has never seen the app, so keep it short and exact.

## 1. Ask the repo, not the user

- **Surface:** what does a user touch: a web page, a command, a desktop app, an API or a library?
- **Run:** the repo's own start command, with ports, environment variables, test data and sign-in.
- **Drive:** existing harnesses first, such as Playwright, a smoke script or requests to the API.
- **Observe:** screenshots, output, response bodies, logs, exit codes or database state.
- **Isolate:** can two copies run side by side? If not, say so.

Ask the user only what you cannot find out.

## 2. Write the guide

- **Launch:** the exact command, how to tell that the app is usable, and how to stop it. It must work from empty data.
- **Healthy:** one read-only check that this is the right build and worth driving.
- **Drive:** real commands and selectors from this repo. Prefer labels and ids over coordinates.
- **Flows:** the three to five most important things a user does, how to do each, and the visible result that proves it.
- **Evidence:** what to save and where. Use the real user path, and check side effects such as files and rows too.
- **Clean up:** stop only what you started, and keep the evidence.

Put anything that must always hold in an npm script instead, so that it can be a check in the factory. The guide only names it.

## 3. Prove it

Follow your own guide from start to clean-up for one flow, and fix what fails. If you may not run commands here, mark the guide as untested at the top.
