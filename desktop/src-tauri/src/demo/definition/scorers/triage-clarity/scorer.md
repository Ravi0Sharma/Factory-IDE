---
name: triage-clarity
description: Does the triage say how to reproduce the problem and where it lives?
agents:
  - triage
labels:
  - value: clear
    description: Reproduction steps and the files involved are stated.
    score: 1
  - value: unclear
    description: Reproduction or files are missing.
    score: 0
passingScore: 1
samplingRate: 0.5
model: gpt-5.6-luna-extra-high
selfImprovement: false
---

Read the triage summary at the end of the run.

Answer **clear** when it lists steps to reproduce and names the files involved.
Answer **unclear** when either is missing.
