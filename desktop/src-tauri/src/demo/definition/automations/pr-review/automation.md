---
displayName: Pull request review
agent: reviewer
stage: review
triggers:
  - provider: github
    event: pull_request.review_requested
    filter:
      reviewer: acme-factory
      repositories:
        - acme-eng/storefront
        - acme-eng/payments-api
        - acme-eng/mobile-app
---

Review the pull request that requested you. Leave one summary comment and inline comments only where they help.
