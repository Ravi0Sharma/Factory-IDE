---
name: agentide-testing
description: Test commands and profiles for each repository.
---

# Testing at AgentIde

- Storefront: `pnpm test --profile fast`, then `pnpm test`.
- Payments API: `go test ./...`. Use `-run` for a single package first.
- Mobile: `./gradlew testDebugUnitTest` and `xcodebuild test -scheme AgentIde`.

Use small fixtures for reconciliation tests. The full ledger fixture takes eight minutes to load.
