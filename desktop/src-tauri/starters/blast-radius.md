---
name: Blast radius
description: Find what a change breaks outside the diff, and prove the one fact it is safe because of. Use when reviewing a change
license: MIT, Copyright (c) 2026 Lauren Tan, shortened for AgentIde
version: cursor/plugins pstack@6806285baa69
---

# Blast radius

Find what a change breaks somewhere else, before it ships. Listing the callers is not the job, since the run already gives you the nearest ones. The job is the breakage a search won't show.

A writeup that sounds right is worthless. Find the one or two facts the change depends on, and take each as far down this list as you can. Say where it stopped.

1. You said so. Worthless on its own.
2. You pointed at the line: a real `file:line`, or the library's own source.
3. You walked the failure step by step and it does not reach.
4. A test or check calls the real code and fails if you are wrong.
5. It was reproduced in the running app.

If this station is read-only, do not run anything. Use the check results you were given, and name the exact test that would reach step 4.

## Steps

1. Read the change: the symbols it adds, changes and deletes, and what now behaves differently.
2. Find the one fact it is safe because of. If it holds, most risky cases are cleared at once. Spend your time here.
3. Look where a search stops: the source and pinned version of a library you call, when things run, and what crosses a boundary, such as JSON from an API, a database column, a saved file, a feature flag or another language reading the same bytes.
4. Give each risk a real likelihood and cost. Never make up a caller or an API. A search that finds nothing is still an answer.

## Report

- **Safe because:** the one fact, the step you reached and the evidence. Write "unproven" if it is.
- **Risks:** how each breaks, the `file:line`, how likely, how bad and how to check.
- **Cleared:** what you checked and why it is fine.
- **Cheapest test** that would catch the real bug.

Keep any closing line or marker the station asks for.
