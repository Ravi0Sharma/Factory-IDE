---
name: agentide-architecture
description: Map of AgentIde's services and who owns them.
---

# AgentIde architecture

| Service | Repository | Owner |
| --- | --- | --- |
| Storefront | agentide/storefront | Web team |
| Payments API | agentide/payments-api | Payments team |
| Mobile apps | agentide/mobile-app | Mobile team |

- The storefront talks to the payments API over gRPC.
- Tax calculation lives in the payments API.
- Feature flags are served by the shared flag service.
