# Acme Engineering factory

This repository defines the Acme Engineering factory: the agents that do the work, the automations that start it,
the scorers that judge it and the blueprint that moves it from request to pull request.

## Layout

| Folder | What lives there |
| --- | --- |
| `agents/` | One folder per worker with its prompt and skills |
| `automations/` | Triggers from Slack, Linear, GitHub and schedules |
| `benchmarks/` | Saved tasks for comparing models and harnesses |
| `prompts/` | Stage prompts used by the blueprint |
| `runners/` | Machine shapes the workers run on |
| `scorers/` | AI judges and their pass criteria |
| `skills/` | Shared know-how any worker can load |
| `webhooks/` | Inbound webhooks that start automations |

## Making changes

1. Open a pull request against `main`.
2. A factory admin reviews it.
3. The new version is live as soon as it is merged.

> Self-improvement suggestions arrive as branches named `self-improvement/…`. Review them like any other change.
