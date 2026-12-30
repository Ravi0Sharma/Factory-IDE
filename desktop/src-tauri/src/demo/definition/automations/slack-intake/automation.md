---
displayName: Slack intake
agent: foreman
stage: start
triggers:
  - provider: slack
    event: app_mention
    filter:
      channel: eng-requests
      sender: anyone
---

Treat the message and the thread above it as the request. React with :eyes: right away and answer in the thread.
