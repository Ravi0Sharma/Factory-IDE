---
displayName: Linear issue handoff
agent: foreman
stage: start
triggers:
  - provider: linear
    event: issue.label_added
    filter:
      team: Engineering
      label: factory
---

Pick up the issue, read its description and comments, and post a comment with the plan of attack before starting.
Link the run in the issue so people can follow along.
