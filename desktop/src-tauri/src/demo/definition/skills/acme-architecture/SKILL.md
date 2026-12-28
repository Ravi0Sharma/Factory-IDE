---
name: acme-architecture
description: Map of Acme's services and who owns them.
---

# Acme architecture

| Service | Repository | Owner |
| --- | --- | --- |
| Storefront | acme-eng/storefront | Web team |
| Payments API | acme-eng/payments-api | Payments team |
| Mobile apps | acme-eng/mobile-app | Mobile team |

- The storefront talks to the payments API over gRPC.
- Tax calculation lives in the payments API.
- Feature flags are served by the shared flag service.
