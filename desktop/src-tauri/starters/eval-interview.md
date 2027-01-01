---
name: Eval interview
description: Interview the user and write eval tasks that show whether a skill, prompt or agent change helps. Use before an experiment in Evals
license: MIT, Copyright (c) LangChain, Inc., adapted for AgentIde
version: langchain-ai/langchain-skills@87f84f40e7d7 langchain-eval-engineering
---

# Eval interview

Find out what "better" means before anything is measured. Inspect first, then interview, then write the tasks.

## 1. Inspect

Read the skill or prompt, the tests and the earlier runs. Look for real failures: repairs, rejected reviews, missed side effects and things the user had to say twice. A real failure makes a better task than an invented one. Do not treat an old answer as the truth.

## 2. Propose one task and interview

Suggest one task from what you found, and say:

- the real work it covers, and what makes it hard
- the failure it can detect
- the evidence that decides the result, independent of what the agent claims
- the main open decision

Ask only what the code and the history cannot answer, with your recommended answer to each question. Then end your reply and wait.

## 3. Write the tasks

Give each task these fields, and get the user's approval:

- **Task:** a short name, and the exact request the agent gets.
- **Start:** the commit or state every attempt begins from.
- **Pass:** pass or fail, never a score of 1 to 5. Prefer a command with an exit code. Use a person's judgment only where no command can decide.
- **Not allowed:** side effects that fail the task.
- **Also right:** other correct solutions the check must accept.
- **Leak:** what would give the answer away, and how it is kept from the agent.

Try each check on a correct result, a wrong but plausible one and a shortcut before you trust it.

## 4. Plan the experiment

AgentIde's Evals compare each task with and without the skill:

- Same start, model and token budget in both variants.
- At least two attempts per task and variant.
- Some tasks for development, and others held out that nobody used while writing the skill.
- Record passed, tokens, seconds, repairs, missed problems and false alarms. Judge cost per passed task, not per attempt.
- Setup, timeout and check failures are invalid attempts. Fix them and run again.

Agree on the pass rate and the highest acceptable cost before the first attempt.
