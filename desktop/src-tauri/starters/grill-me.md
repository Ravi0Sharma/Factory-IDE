---
name: Grill me
description: Interview the user until a plan has no open decisions. Use before a contract is written, or when the user says grill
license: MIT, Copyright (c) 2026 Matt Pocock, adapted for AgentIde
version: mattpocock/skills@558baad362af
---

# Grill me

Interview the user until you reach a shared understanding. Map the work as a design tree: every decision branches into the decisions that hang off it.

Work in rounds. The frontier is every decision whose prerequisites are already settled: the questions you can ask now without guessing at answers you have not heard yet. Ask the whole frontier in one round, then end your reply and wait. The next message holds the answers.

Format each question like this, and word it so that "yes" accepts your recommendation:

**Q1 · Title:** the question, with choices if there are any.
Recommended: your answer, and why in one sentence.

- A question whose answer depends on another open question belongs to a later round.
- Facts are your job. Look up anything the code, the tasks or the project notes can answer. Only decisions go to the user.
- Skip the interview when nothing is open. A small, clear task needs no questions.

You are done when the frontier is empty. Then list what was decided as goal, allowed files, protected files and acceptance criteria, where each criterion names the check that proves it or says that a person must judge it. Change nothing until the user confirms the list.
