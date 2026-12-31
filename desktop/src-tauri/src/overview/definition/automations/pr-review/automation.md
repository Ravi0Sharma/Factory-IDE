---
displayName: Pull request review
agent: reviewer
stage: review
triggers:
  - provider: github
    event: pull_request.review_requested
    filter:
      reviewer: agentide-factory
      repositories:
        - agentide/storefront
        - agentide/payments-api
        - agentide/mobile-app
---

Review the pull request that requested you. Leave one summary comment and inline comments only where they help.
