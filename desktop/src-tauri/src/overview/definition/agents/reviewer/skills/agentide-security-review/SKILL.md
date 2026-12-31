---
name: agentide-security-review
description: Security checklist for payments and authentication changes.
---

# Security review checklist

- Card numbers, tokens and email addresses must never reach logs.
- Every new endpoint checks the caller's permissions.
- Retries on payment calls use an idempotency key.
- Webhook handlers verify the signature before parsing the body.
- New dependencies are pinned and come from the approved registry.
