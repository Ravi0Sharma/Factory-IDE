---
name: tests-run
description: Did the worker actually run the tests?
agents:
  - implementer
labels:
  - value: tests_run
    description: The test command and its result are visible in the run.
    score: 1
  - value: tests_skipped
    description: No test command, or the result is missing.
    score: 0
passingScore: 1
samplingRate: 1
model: gpt-5.6-luna-extra-high
selfImprovement: true
---

Look through the commands in the run log.

Answer **tests_run** when a test command ran and its output shows the result.
Answer **tests_skipped** when tests were not run, or only a type check or lint ran.
