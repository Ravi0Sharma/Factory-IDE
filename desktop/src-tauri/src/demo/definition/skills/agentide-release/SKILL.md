---
name: agentide-release
description: How AgentIde ships web and mobile releases.
---

# Releasing at AgentIde

- The storefront deploys from `main` several times a day.
- The payments API deploys behind a canary that takes 30 minutes.
- Mobile apps ship every second Tuesday. Cut the release branch on the Thursday before.
- Never merge to a release branch without a linked issue.
