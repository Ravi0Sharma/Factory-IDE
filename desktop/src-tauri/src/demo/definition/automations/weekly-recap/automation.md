---
displayName: Weekly engineering recap
agent: foreman
stage: start
triggers:
  - provider: schedule
    schedule:
      cron: "0 15 * * 1"
      timezone: UTC
---

Summarize last week's factory work for #eng-requests: what shipped, what is blocked, and the three most expensive runs.
