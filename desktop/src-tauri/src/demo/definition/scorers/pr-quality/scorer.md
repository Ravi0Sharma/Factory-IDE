---
name: pr-quality
description: Is the pull request focused and does it come with a test?
agents:
  - implementer
labels:
  - value: pass
    description: A focused pull request with a test that covers the change.
    score: 1
  - value: fail
    description: The pull request mixes concerns or has no test for the change.
    score: 0
passingScore: 1
samplingRate: 1
model: gpt-5.6-luna-extra-high
selfImprovement: true
---

Read the pull request diff and description from the run.

Answer **pass** when the change addresses one concern and includes a test that would fail without it.
Answer **fail** otherwise, and say in one sentence what is missing.
