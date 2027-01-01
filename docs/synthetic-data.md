# Synthetic factory data

The factory overview showed generated data until January 2027. It was removed from the app when the pages moved to real project data. This is the reference copy, taken from commit `1cfc48e`. **Nothing here is real**: people, runs, costs and pull requests are made up.

The lossless dataset, with all 1,173 runs and their logs, is in [synthetic-data-full.md](synthetic-data-full.md).

## Contents

People · Factory · Agents · Blueprint · Automations and integrations · Runs · Example run · Inbox · Metrics · Scorers · Self-improvement · Benchmarks · Settings · Definition files

## People

| id | name | email | role | initials | color |
|---|---|---|---|---|---|
| maya | Maya Chen | maya.chen@agentide.example | Admin | M | #9352ff |
| jonas | Jonas Okafor | jonas.okafor@agentide.example | Editor | J | #085aff |
| priya | Priya Raman | priya.raman@agentide.example | Editor | P | #e4572e |
| leo | Leo Martins | leo.martins@agentide.example | Factory user | L | #16a34a |
| sam | Sam Whitaker | sam.whitaker@agentide.example | Factory user | S | #db2777 |

## Factory

| uid | team_uid | name | alias | handle | description | created_at | created_by | default_model | credential_strategy | repositories | credits | plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| fac_01JBX7Q2M4AGNT | team_01JBX7AGNTENG | AgentIde | agentide | @agentide | Turns Slack requests and Linear issues into reviewed pull requests for the AgentIde storefront, payments API and mobile app. | 2026-03-02T09:14:00Z | maya | Claude Sonnet 5.5 (high) | per-factory | [{"name":"agentide/storefront","kind":"Web"},{"name":"agentide/payments-api","kind":"Go"},{"name":"agentide/mobile-app","kind":"iOS and Android"}] | {"team":25010,"personal":3760,"personalLimit":10000,"resetsOn":"2026-12-01","expiresOn":"2027-03-01"} | Build Business |

## Agents

| id | name | type | model | harness | host | runner | skills | mcps | secrets | description |
|---|---|---|---|---|---|---|---|---|---|---|
| foreman | Foreman | FOREMAN | Claude Sonnet 5.5 (high) | AgentIde | Cloud | Cloud Linux 4 vCPU | ["agentide-slack-etiquette"] | [] | [] | Receives every request, routes it through the blueprint and reports back where it came from. Never writes code itself. |
| triage | Triage | TRIAGE | Claude Sonnet 5.5 (high) | AgentIde | Cloud | Cloud Linux 4 vCPU | [] | ["sentry"] | [] | Reproduces the problem, finds the files and owners involved, sizes the work and asks at most one question. |
| planner | Planner | SPEC | GPT-6.2 Sol (high reasoning) | AgentIde | Cloud | Cloud Linux 4 vCPU | [] | [] | [] | Writes a plan of at most one page for changes that touch more than one service, and waits for approval. |
| implementer | Implementer | IMPLEMENT | Claude Sonnet 5.5 (high) | AgentIde | Cloud | Cloud Linux 8 vCPU | [] | [] | ["NPM_READ_TOKEN"] | Makes the change, runs the tests and opens a draft pull request with screenshots where the UI changed. |
| reviewer | Reviewer | REVIEW | GPT-6.2 Sol (high reasoning) | AgentIde | Cloud | Cloud Linux 4 vCPU | ["agentide-security-review"] | [] | [] | Reviews the pull request, then approves it or asks for changes. Never merges. |

## Blueprint

### Stages

| name | display_name | worker | outputs | inputs | parent | humanGates | entry | exit |
|---|---|---|---|---|---|---|---|---|
| start | Start | foreman | ["request"] |  |  |  |  |  |
| delivery | Delivery | foreman | ["pull request or answer","delivery status"] | ["request","source thread or issue"] |  |  |  |  |
| start | Start | foreman |  |  | delivery |  |  |  |
| triage | Triage | triage |  |  | delivery | ["One clarifying question when the request is ambiguous"] | [{"rule":"New work (default)","from":"Start"}] | [{"rule":"Touches more than one service","to":"Plan"},{"rule":"Small, well-understood change","to":"Implement"},{"rule":"An answer is enough as delivery","to":"End"}] |
| plan | Plan | planner |  |  | delivery | ["Plan approval"] | [{"rule":"Touches more than one service","from":"Triage"}] | [{"rule":"The plan is approved","to":"Implement"}] |
| implement | Implement | implementer |  |  | delivery |  | [{"rule":"Reviewer asked for changes","from":"Start"},{"rule":"Small, well-understood change","from":"Triage"},{"rule":"The plan is approved","from":"Plan"},{"rule":"Changes requested","from":"Review"}] | [{"rule":"Pull request is open (default)","to":"Review"},{"rule":"Documentation only","to":"End"}] |
| review | Review | reviewer |  |  | delivery |  | [{"rule":"Pull request is open (default)","from":"Implement"}] | [{"rule":"Changes requested","to":"Implement"},{"rule":"Approved","to":"End"}] |
| end | End | foreman |  |  | delivery |  |  |  |
| recap | Recap | foreman |  |  |  | ["Merging the pull request"] |  |  |
| end | End | foreman |  |  |  |  |  |  |

### Transitions

| id | from | to | label | rule |
|---|---|---|---|---|
| t1 | start | delivery | Always | always |
| t2 | delivery.start | delivery.triage | New work | request.kind == "new"   # default |
| t3 | delivery.start | delivery.implement | A reviewer has asked for changes | pull_request.review_state == "changes_requested" |
| t4 | delivery.triage | delivery.plan | Touches more than one service | triage.services_touched > 1 |
| t5 | delivery.triage | delivery.implement | Small, well-understood change | triage.size in ["xs", "s"] and triage.confidence == "high" |
| t6 | delivery.triage | delivery.end | An answer is enough as delivery | triage.answer_only == true |
| t7 | delivery.plan | delivery.implement | The plan is approved | plan.approved_by != null |
| t8 | delivery.implement | delivery.review | Pull request is open | pull_request.state == "open"   # default |
| t9 | delivery.implement | delivery.end | Documentation only | diff.paths.all(p => p.startsWith("docs/")) |
| t10 | delivery.review | delivery.implement | Changes requested | review.verdict == "changes_requested" |
| t11 | delivery.review | delivery.end | Approved | review.verdict == "approved" |
| t12 | delivery | recap | Delivered or blocked | delivery.status in ["delivered", "blocked"] |
| t13 | recap | end | Always | always |

### Stage prompts

**start**

```
# Intake

Every request enters the factory here, whether it comes from Slack, Linear or a scheduled automation.

- Read the whole thread or issue before doing anything.
- Restate the request in one sentence so the requester can correct you early.
- Hand the work to **Delivery** with the original link attached.
```

**delivery**

```
# Delivery

Turn one request into something shipped: a reviewed pull request, or an answer when no code is needed.

- Start in **Triage** unless a reviewer has asked for changes on an existing pull request.
- Keep the requester updated in the original thread at each stage change.
- Stop and ask when a stage reports that it is blocked.
```

**delivery.start**

```
# Delivery start

Decide where the work begins inside Delivery.

- New requests go to **Triage**.
- Follow-ups on a pull request with requested changes go straight to **Implement**.
```

**delivery.triage**

```
# Triage

Understand the problem before anyone writes code.

1. Reproduce the issue, or explain why it cannot be reproduced.
2. List the files involved and who owns them.
3. Size the change: xs, s, m or l.
4. Ask **at most one** question, and only when the answer changes what gets built.

Use the `sentry` MCP server to look up recent errors.
```

**delivery.plan**

```
# Plan

Write a plan of one page or less for work that touches more than one service.

- Name every service and migration involved.
- Put risky changes behind a feature flag.
- The plan needs a human approval before **Implement** starts.
```

**delivery.implement**

```
# Implement

Make the change and prove it works.

- Keep the diff focused on the request.
- Add or update a test that fails without the change.
- Run the fast test profile first, then the full suite.
- Open a **draft** pull request with screenshots when the UI changes.
```

**delivery.review**

```
# Review

Review the pull request as a careful teammate would.

- Check that the change does what the request asked, and nothing more.
- Look for missing tests, logged secrets and personal data.
- Approve, or ask for changes with concrete suggestions. Never merge.
```

**delivery.end**

```
# Delivery end

Collect the outcome of Delivery: the pull request link, or the written answer, and the final status.
```

**recap**

```
# Recap

Report back where the request came from.

- Summarise what changed and link the pull request.
- If the run was blocked, say what is needed and from whom.
- A human merges the pull request; remind them politely if it waits for more than a day.
```

**end**

```
# End

The run is finished. Nothing runs in this stage; it records the final state for metrics and scoring.
```

### Versions

| hash | date | message | author |
|---|---|---|---|
| c54e14a | 2026-10-29T14:02:00Z | Use a larger runner for payments work | jonas |
| ddbc4eb | 2026-10-28T09:40:00Z | Require a test for every UI state fix | maya |
| d9508b5 | 2026-09-14T16:21:00Z | Check secrets before running tests | priya |
| 3e83bea | 2026-08-31T11:05:00Z | Run the fast test profile first | maya |
| 38db1a8 | 2026-03-02T09:14:00Z | Factory created | maya |

## Automations and integrations

| id | name | agent | stage | trigger | enabled | last_run |
|---|---|---|---|---|---|---|
| slack-intake | Slack intake | foreman | start | {"provider":"slack","summary":"App mentioned in #eng-requests"} | True | 2026-11-01T11:35:00Z |
| linear-handoff | Linear issue handoff | foreman | start | {"provider":"linear","summary":"Label \"factory\" added in team Engineering"} | True | 2026-11-01T10:25:00Z |
| pr-review | Pull request review | reviewer | review | {"provider":"github","summary":"Review requested from agentide-factory in 3 repositories"} | True | 2026-10-31T15:25:00Z |
| weekly-recap | Weekly engineering recap | foreman | start | {"provider":"schedule","summary":"Mondays at 3:00 PM UTC"} | True | 2026-10-26T15:00:00Z |

### Runners

| id | name | shape | isDefault | description |
|---|---|---|---|---|
| cloud-linux | Cloud Linux 4 vCPU | 4 vCPU · 16 GB | True | Standard runner for most work |
| cloud-linux-large | Cloud Linux 8 vCPU | 8 vCPU · 32 GB | False | Payments test suite and Android builds |

### Secrets (names only)

| name | type | createdBy | createdAt |
|---|---|---|---|
| NPM_READ_TOKEN | Token | jonas | 2026-03-04T10:00:00Z |
| SENTRY_AUTH_TOKEN | Token | priya | 2026-03-05T10:00:00Z |
| PAYMENTS_SANDBOX_KEY | API key | jonas | 2026-04-12T10:00:00Z |
| ANTHROPIC_API_KEY | Provider secret | maya | 2026-03-02T10:00:00Z |
| DEPLOY_WEBHOOK_SECRET | Webhook secret | maya | 2026-06-18T10:00:00Z |

### MCP servers

| id | name | description | managed |
|---|---|---|---|
| linear | Linear | Issues, comments and projects | True |
| sentry | Sentry | Errors, traces and releases | False |
| agentide-docs | AgentIde internal docs | Architecture notes and runbooks | False |

### Webhooks

| id | name | auth | status | last_delivery | url | uid | secret | created_at | deliveries |
|---|---|---|---|---|---|---|---|---|---|
| deploy-failures | deploy-failures | HMAC signature | Active | 2026-10-30T22:14:00Z | https://hooks.agentide.example/f/agentide/deploy-failures | whk_01JC2DEPLOYFAIL | DEPLOY_WEBHOOK_SECRET | 2026-06-18T10:02:00Z | [{"id":"dlv_3","at":"2026-10-30T22:14:00Z","result":"Accepted"},{"id":"dlv_2","at":"2026-10-30T22:14:03Z","result":"Duplicate"},{"id":"dlv_1","at":"2026-10-21T08:51:00Z","result":"Rejected (auth)"}] |

## Runs

396 top-level runs and 777 worker runs. Top-level states: SUCCEEDED 380, CANCELLED 6, FAILED 5, BLOCKED 3, INPROGRESS 2.

| run | title | state | source | stage | by | created | min | USD | tokens | PRs | workers |
|---|---|---|---|---|---|---|---|---|---|---|---|
| run_01118X9RCY | Score Investigate p95 latency spike on /v1/charges · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 11:50 | 18 | 0.15 | 39074 |  | 0 |
| run_01078X2YY2 | Score Investigate p95 latency spike on /v1/charges · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 11:50 | 14 | 0.10 | 18074 |  | 0 |
| run_00001K63Z | Investigate p95 latency spike on /v1/charges | INPROGRESS | SLACK | triage | priya | 2026-11-01 11:35 | 0 | 3.22 | 761181 |  | 1 |
| run_01079M3521 | Score Add saved carts for signed-in users · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 10:41 | 22 | 0.24 | 50218 |  | 0 |
| run_01119M9XGX | Score Add saved carts for signed-in users · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 10:41 | 17 | 0.14 | 30241 |  | 0 |
| run_00003XIBX | Add saved carts for signed-in users | INPROGRESS | LINEAR | implement | maya | 2026-11-01 10:25 | 0 | 10.73 | 2652386 | #1209 draft | 3 |
| run_01120AA3KW | Score Rotate the payments sandbox webhook secret · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 07:27 | 19 | 0.21 | 39638 |  | 0 |
| run_01080A3B60 | Score Rotate the payments sandbox webhook secret · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 07:27 | 8 | 0.17 | 41865 |  | 0 |
| run_00007Q16RT | Rotate the payments sandbox webhook secret | BLOCKED | SLACK | triage | jonas | 2026-11-01 07:00 | 22 | 1.23 | 244697 |  | 1 |
| run_01081K3H9Z | Score Delivery ETA shows the wrong day near midnight · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 05:33 | 7 | 0.26 | 60557 |  | 0 |
| run_01121KA9OV | Score Delivery ETA shows the wrong day near midnight · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 05:33 | 12 | 0.23 | 47478 |  | 0 |
| run_00009M1IZR | Delivery ETA shows the wrong day near midnight | BLOCKED | LINEAR | triage | sam | 2026-11-01 05:00 | 12 | 2.32 | 425562 |  | 1 |
| run_01082Q3NDY | Score Add Klarna as a payment method · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 03:41 | 21 | 0.09 | 18304 |  | 0 |
| run_01122QAFSU | Score Add Klarna as a payment method · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 03:41 | 8 | 0.19 | 38917 |  | 0 |
| run_00011K1V7P | Add Klarna as a payment method | BLOCKED | LINEAR | plan | maya | 2026-11-01 03:00 | 19 | 2.83 | 733508 |  | 2 |
| run_01123XALWT | Score Fix Android push notification deep links · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 01:24 | 18 | 0.25 | 47098 |  | 0 |
| run_01083X3THX | Score Fix Android push notification deep links · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-11-01 01:24 | 20 | 0.25 | 56139 |  | 0 |
| run_00014M2DJM | Fix Android push notification deep links | FAILED | SLACK | triage | leo | 2026-11-01 01:00 | 20 | 1.73 | 393828 |  | 1 |
| run_01124MAS0S | Score Migrate order exports to the new warehouse schema · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 22:44 | 15 | 0.08 | 18986 |  | 0 |
| run_01084M3ZLW | Score Migrate order exports to the new warehouse schema · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 22:44 | 8 | 0.29 | 59197 |  | 0 |
| run_00016K2PRK | Migrate order exports to the new warehouse schema | FAILED | LINEAR | implement | jonas | 2026-10-31 22:00 | 25 | 8.37 | 1734817 | #1208 closed | 3 |
| run_01125AAY4R | Score Redact search queries from storefront API logs · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:24 | 14 | 0.30 | 63576 |  | 0 |
| run_01085A45PV | Score Redact search queries from storefront API logs · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:24 | 13 | 0.23 | 48158 |  | 0 |
| run_01126KB48Q | Score Reduce third-party script cost on checkout · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:13 | 17 | 0.14 | 35631 |  | 0 |
| run_01127QBACP | Score Review PR #1200: add tests for the address form · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:02 | 21 | 0.18 | 36446 |  | 0 |
| run_01086K4BTU | Score Reduce third-party script cost on checkout · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:13 | 8 | 0.12 | 24374 |  | 0 |
| run_01087Q4HXT | Score Review PR #1200: add tests for the address form · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 16:02 | 14 | 0.25 | 63940 |  | 0 |
| run_00020A3E7G | Redact search queries from storefront API logs | SUCCEEDED | SLACK | review | maya | 2026-10-31 16:00 | 20 | 5.59 | 1394443 | #1206 merged | 3 |
| run_00024M42NC | Reduce third-party script cost on checkout | SUCCEEDED | LINEAR | review | sam | 2026-10-31 15:49 | 15 | 4.27 | 875867 | #1207 open | 3 |
| run_00028X4R38 | Review PR #1200: add tests for the address form | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-31 15:25 | 25 | 2.86 | 703434 | #1200 merged | 1 |
| run_01088X4O1S | Score Fix double charge on retried card payments · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 10:39 | 17 | 0.13 | 29560 |  | 0 |
| run_01128XBGGO | Score Fix double charge on retried card payments · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 10:39 | 9 | 0.19 | 35873 |  | 0 |
| run_00030A53B6 | Fix double charge on retried card payments | SUCCEEDED | SLACK | review | jonas | 2026-10-31 10:00 | 27 | 10.48 | 2263106 | #1205 merged | 3 |
| run_01166KHWNM | Self-improvement analysis 1 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-10-31 09:00 | 11 | 0.71 | 173915 |  | 0 |
| run_01089M4U5R | Score Checkout button stays disabled after removing a coupon · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 06:29 | 22 | 0.28 | 66626 |  | 0 |
| run_01129MBMKN | Score Checkout button stays disabled after removing a coupon · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-31 06:29 | 15 | 0.11 | 27334 |  | 0 |
| run_00034M5RR2 | Checkout button stays disabled after removing a coupon | SUCCEEDED | LINEAR | review | maya | 2026-10-31 06:00 | 14 | 4.54 | 1125464 | #1204 merged | 3 |
| run_01130ABSOM | Score Document currency rounding rules in the API reference · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 22:35 | 20 | 0.21 | 48281 |  | 0 |
| run_01090A509Q | Score Document currency rounding rules in the API reference · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 22:35 | 14 | 0.13 | 24430 |  | 0 |
| run_00038X6G6Y | Document currency rounding rules in the API reference | SUCCEEDED | SLACK | implement | priya | 2026-10-30 21:58 | 26 | 3.93 | 781268 | #1203 merged | 2 |
| run_01091K56DP | Score Android: the address form loses its state on rotation · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 19:16 | 7 | 0.22 | 51475 |  | 0 |
| run_01131KBYSL | Score Android: the address form loses its state on rotation · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 19:16 | 11 | 0.20 | 42193 |  | 0 |
| run_00041K6YIV | Android: the address form loses its state on rotation | SUCCEEDED | LINEAR | review | leo | 2026-10-30 18:43 | 29 | 9.64 | 2427197 | #1202 merged | 3 |
| run_01092Q5CHO | Score Review PR #1198: clean up the header navigation · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 18:31 | 10 | 0.18 | 37322 |  | 0 |
| run_01132QC4WK | Score Review PR #1198: clean up the header navigation · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 18:31 | 15 | 0.29 | 57115 |  | 0 |
| run_01133XCB0J | Score Add a push opt-in prompt to the mobile app · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 18:28 | 20 | 0.11 | 25652 |  | 0 |
| run_01093X5ILN | Score Add a push opt-in prompt to the mobile app · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 18:28 | 12 | 0.20 | 50586 |  | 0 |
| run_00045A7MYR | Review PR #1198: clean up the header navigation | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-30 17:59 | 19 | 1.64 | 320086 | #1198 merged | 1 |
| run_00047Q7Z6P | Add a push opt-in prompt to the mobile app | SUCCEEDED | WEB_APP | review | maya | 2026-10-30 17:33 | 36 | 18.83 | 3425556 | #1199 merged | 4 |
| run_01134MCH4I | Score Missing translations on the returns flow in Polish · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 16:16 | 19 | 0.10 | 21266 |  | 0 |
| run_01094M5OPM | Score Missing translations on the returns flow in Polish · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 16:16 | 10 | 0.29 | 64106 |  | 0 |
| run_00052Q8TQK | Missing translations on the returns flow in Polish | SUCCEEDED | SLACK | review | sam | 2026-10-30 15:35 | 19 | 10.61 | 2013320 | #1197 merged | 3 |
| run_01095A5UTL | Score How does the recommendations widget work? · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 14:28 | 18 | 0.29 | 57194 |  | 0 |
| run_01135ACN8H | Score How does the recommendations widget work? · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 14:28 | 8 | 0.28 | 60024 |  | 0 |
| run_00056K9I6G | How does the recommendations widget work? | SUCCEEDED | SLACK | triage | maya | 2026-10-30 14:07 | 18 | 2.34 | 437942 |  | 1 |
| run_01096K60XK | Score Android: the cart loses its state on rotation · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 14:06 | 7 | 0.21 | 41137 |  | 0 |
| run_01136KCTCG | Score Android: the cart loses its state on rotation · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 14:06 | 9 | 0.09 | 18866 |  | 0 |
| run_00058X9UEE | Android: the cart loses its state on rotation | SUCCEEDED | LINEAR | review | sam | 2026-10-30 13:17 | 31 | 8.05 | 1646492 | #1196 merged | 3 |
| run_01137QCZGF | Score Review PR #1201: lazy-load product images · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 12:23 | 18 | 0.27 | 53038 |  | 0 |
| run_01097Q671J | Score Review PR #1201: lazy-load product images · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 12:23 | 13 | 0.27 | 56899 |  | 0 |
| run_00062QAIUA | Review PR #1201: lazy-load product images | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-30 12:00 | 12 | 2.05 | 421016 | #1201 merged | 1 |
| run_01098X6D5I | Score Which service owns tax calculation? · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 10:15 | 10 | 0.15 | 33572 |  | 0 |
| run_00064MAV28 | Which service owns tax calculation? | SUCCEEDED | SLACK | triage | priya | 2026-10-30 09:39 | 16 | 2.98 | 692923 |  | 1 |
| run_01099M6J9H | Score Document the payments retry policy · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 06:45 | 21 | 0.09 | 17182 |  | 0 |
| run_00066KB7A6 | Document the payments retry policy | SUCCEEDED | SLACK | implement | leo | 2026-10-30 06:00 | 25 | 3.83 | 782383 |  | 2 |
| run_01100A6PDG | Score Upgrade pgx in payments-api · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 03:32 | 10 | 0.12 | 27491 |  | 0 |
| run_00069MBPM3 | Upgrade pgx in payments-api | SUCCEEDED | LINEAR | review | priya | 2026-10-30 02:56 | 25 | 7.86 | 1578512 | #1195 merged | 3 |
| run_01101K6VHF | Score Improve load time of the home page · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-30 01:32 | 21 | 0.09 | 16522 |  | 0 |
| run_00073XCE1Z | Improve load time of the home page | SUCCEEDED | LINEAR | review | maya | 2026-10-30 00:58 | 15 | 7.59 | 1594756 | #1194 merged | 3 |
| run_01102Q71LE | Score Webhook charge.disputed events arrive out of order · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 22:16 | 19 | 0.28 | 62109 |  | 0 |
| run_00077QD2HV | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | leo | 2026-10-29 21:46 | 24 | 8.08 | 1685182 | #1193 merged | 3 |
| run_01103X77PD | Score Upgrade zod in storefront · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 16:34 | 22 | 0.21 | 39720 |  | 0 |
| run_00081KDQXR | Upgrade zod in storefront | SUCCEEDED | SLACK | review | jonas | 2026-10-29 16:00 | 14 | 3.35 | 715205 | #1192 merged | 3 |
| run_01104M7DTC | Score Improve load time of the home page · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 13:37 | 12 | 0.22 | 55640 |  | 0 |
| run_00085AEFDN | Improve load time of the home page | SUCCEEDED | LINEAR | review | leo | 2026-10-29 13:03 | 23 | 7.14 | 1564446 | #1191 merged | 3 |
| run_01105A7JXB | Score Add wishlist sharing · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 09:53 | 17 | 0.10 | 20755 |  | 0 |
| run_00089MF3TJ | Add wishlist sharing | SUCCEEDED | WEB_APP | review | maya | 2026-10-29 09:04 | 39 | 24.41 | 4730009 | #1190 merged | 4 |
| run_01167QI2RL | Self-improvement analysis 2 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-10-29 09:00 | 12 | 1.59 | 405942 |  | 0 |
| run_01106K7Q1A | Score Missing translations on the returns flow in Dutch · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 07:30 | 15 | 0.09 | 22303 |  | 0 |
| run_00094MFYDE | Missing translations on the returns flow in Dutch | SUCCEEDED | SLACK | review | maya | 2026-10-29 07:04 | 16 | 6.40 | 1581589 | #1189 merged | 3 |
| run_01107Q7W59 | Score Webhook charge.captured events arrive out of order · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 03:40 | 9 | 0.14 | 35363 |  | 0 |
| run_00098XGMTA | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-10-29 03:02 | 19 | 8.02 | 1736461 | #1188 merged | 3 |
| run_01108X8298 | Score Webhook payout.paid events arrive out of order · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-29 00:55 | 10 | 0.18 | 46347 |  | 0 |
| run_00102QHB96 | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-10-29 00:19 | 27 | 9.03 | 1990770 | #1187 merged | 3 |
| run_01109M88D7 | Score Webhook invoice.finalized events arrive out of order · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 20:46 | 13 | 0.11 | 27954 |  | 0 |
| run_00106KHZP2 | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-10-28 19:57 | 31 | 8.09 | 2096718 | #1186 merged | 3 |
| run_01110A8EH6 | Score Add low-stock badges on the product page · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 18:35 | 20 | 0.11 | 22386 |  | 0 |
| run_00110AIO4Y | Add low-stock badges on the product page | SUCCEEDED | WEB_APP | review | maya | 2026-10-28 18:05 | 25 | 11.65 | 2181580 | #1185 merged | 4 |
| run_01111K8KL5 | Score iOS: the payment sheet ignores the system text size · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 13:30 | 9 | 0.20 | 48619 |  | 0 |
| run_00115AJIOT | iOS: the payment sheet ignores the system text size | SUCCEEDED | LINEAR | review | priya | 2026-10-28 12:53 | 23 | 9.64 | 2294392 | #1184 merged | 3 |
| run_01112Q8QP4 | Score Add saved addresses in the app · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 11:10 | 16 | 0.20 | 44825 |  | 0 |
| run_00119MK74P | Add saved addresses in the app | SUCCEEDED | LINEAR | review | priya | 2026-10-28 10:15 | 41 | 21.52 | 3975613 | #1183 merged | 4 |
| run_01113X8WT3 | Score Review PR #1182: update the onboarding copy · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 08:24 | 13 | 0.11 | 19472 |  | 0 |
| run_00124ML1OK | Review PR #1182: update the onboarding copy | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-28 07:43 | 20 | 1.96 | 453237 | #1182 merged | 1 |
| run_01114M92X2 | Score Improve load time of the home page · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-28 03:31 | 16 | 0.19 | 46041 |  | 0 |
| run_00126KLDWI | Improve load time of the home page | SUCCEEDED | LINEAR | review | jonas | 2026-10-28 02:52 | 23 | 7.74 | 1509540 | #1181 merged | 3 |
| run_01115A9911 | Score Flaky test: CheckoutSummary renders tax lines · tests-run | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-27 23:37 | 11 | 0.24 | 61999 |  | 0 |
| run_00130AM2CE | Flaky test: CheckoutSummary renders tax lines | SUCCEEDED | SLACK | review | sam | 2026-10-27 23:09 | 20 | 3.39 | 631556 | #1180 merged | 3 |
| run_01116K9F50 | Score How does the feature flag service pick variants? · triage-clarity | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-27 19:30 | 11 | 0.18 | 36630 |  | 0 |
| run_00134MMQSA | How does the feature flag service pick variants? | SUCCEEDED | SLACK | implement | maya | 2026-10-27 19:04 | 19 | 2.62 | 630932 |  | 2 |
| run_01117Q9L8Z | Score Missing translations on the product page in Swedish · pr-quality | SUCCEEDED | RUN_SCORER | review | foreman | 2026-10-27 18:39 | 7 | 0.22 | 54189 |  | 0 |
| run_00137QN947 | Missing translations on the product page in Swedish | SUCCEEDED | SLACK | review | leo | 2026-10-27 18:13 | 23 | 10.84 | 2308906 | #1179 merged | 3 |
| run_00141KNXK3 | Android: the wishlist clips labels at large text sizes | SUCCEEDED | LINEAR | review | maya | 2026-10-27 14:49 | 18 | 7.22 | 1381073 | #1178 merged | 3 |
| run_00145AOLZZ | Missing translations on the checkout in Polish | SUCCEEDED | SLACK | review | priya | 2026-10-27 11:08 | 16 | 6.82 | 1421492 | #1177 merged | 3 |
| run_00354MO326 | Reduce the storefront bundle below 250 KB | FAILED | LINEAR | implement | priya | 2026-10-27 09:12 | 24 | 7.32 | 1774792 |  | 2 |
| run_01168XI8VK | Self-improvement analysis 3 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-10-27 09:00 | 20 | 1.37 | 247964 |  | 0 |
| run_00149MPAFV | Improve load time of the home page | SUCCEEDED | LINEAR | review | priya | 2026-10-27 07:31 | 14 | 6.58 | 1360035 | #1176 merged | 3 |
| run_00153XPYVR | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | priya | 2026-10-27 03:08 | 23 | 11.96 | 2165537 | #1175 merged | 3 |
| run_00157QQNBN | Missing translations on the returns flow in French | SUCCEEDED | SLACK | review | maya | 2026-10-27 00:50 | 28 | 10.97 | 2431665 | #1174 merged | 3 |
| run_00161KRBRJ | Missing translations on the gift cards in German | SUCCEEDED | SLACK | review | sam | 2026-10-26 21:38 | 34 | 10.96 | 2796097 | #1173 merged | 3 |
| run_00165AS07F | Review PR #1172: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-26 17:19 | 23 | 1.38 | 250702 | #1172 merged | 1 |
| run_00167QSCFD | Android: the search results loses its state on rotation | SUCCEEDED | LINEAR | review | sam | 2026-10-26 13:32 | 29 | 6.74 | 1309878 | #1171 merged | 3 |
| run_00171KT0V9 | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-10-26 09:15 | 30 | 10.77 | 2367229 | #1170 merged | 3 |
| run_00175ATPB5 | Review PR #1169: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-26 07:50 | 14 | 1.08 | 249258 | #1169 merged | 1 |
| run_00177QU1J3 | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | leo | 2026-10-26 02:03 | 27 | 7.20 | 1765518 | #1168 merged | 3 |
| run_00181KUPYZ | Which service owns tax calculation? | SUCCEEDED | SLACK | implement | priya | 2026-10-25 22:57 | 18 | 3.66 | 810673 |  | 2 |
| run_00184MV8AW | Upgrade stripe-go in payments-api | SUCCEEDED | LINEAR | review | sam | 2026-10-25 20:38 | 14 | 5.01 | 1281078 | #1167 merged | 3 |
| run_00188XVWQS | Upgrade Kotlin in mobile-app | SUCCEEDED | LINEAR | review | priya | 2026-10-25 18:17 | 12 | 3.81 | 874565 | #1166 merged | 3 |
| run_00192QWL6O | iOS: the order list ignores the system text size | SUCCEEDED | LINEAR | review | leo | 2026-10-25 12:17 | 22 | 6.42 | 1209020 | #1165 merged | 3 |
| run_00196KX9MK | Flaky test: refund_webhook_test | SUCCEEDED | LINEAR | review | leo | 2026-10-25 09:17 | 15 | 5.84 | 1374341 | #1164 merged | 3 |
| run_00200AXY2G | Missing translations on the returns flow in Polish | SUCCEEDED | SLACK | review | sam | 2026-10-25 06:14 | 13 | 5.35 | 997002 | #1163 merged | 3 |
| run_00204MYMIC | Upgrade stripe-go in payments-api | SUCCEEDED | LINEAR | review | leo | 2026-10-25 02:38 | 23 | 8.00 | 1820764 | #1162 merged | 3 |
| run_00208XZAY8 | Upgrade grpc-go in payments-api | SUCCEEDED | SLACK | review | maya | 2026-10-25 00:34 | 11 | 3.57 | 686004 | #1161 merged | 3 |
| run_00212QZZE4 | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-10-24 19:30 | 23 | 10.57 | 2612568 | #1160 merged | 3 |
| run_00216K0NU0 | Add Apple Pay express checkout | SUCCEEDED | WEB_APP | review | priya | 2026-10-24 15:39 | 42 | 23.62 | 5553996 | #1159 merged | 4 |
| run_00357QOLE3 | Webhook charge.refunded events arrive out of order | FAILED | SLACK | implement | jonas | 2026-10-24 14:30 | 26 | 13.10 | 2660311 |  | 2 |
| run_00221K1IDV | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | leo | 2026-10-24 12:11 | 27 | 5.78 | 1279838 | #1158 merged | 3 |
| run_00225A26TR | Improve load time of the checkout page | SUCCEEDED | LINEAR | review | jonas | 2026-10-24 09:16 | 16 | 6.71 | 1448027 | #1157 merged | 3 |
| run_00229M2V9N | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | jonas | 2026-10-24 07:43 | 29 | 7.89 | 1769633 | #1156 merged | 3 |
| run_00233X3JPJ | How are refunds reconciled with payouts? | SUCCEEDED | SLACK | triage | sam | 2026-10-24 01:54 | 10 | 2.63 | 484465 |  | 1 |
| run_00235A3VXH | Review PR #1155: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-23 23:53 | 16 | 1.26 | 233057 | #1155 merged | 1 |
| run_00237Q485F | Missing translations on the order history in German | SUCCEEDED | SLACK | review | priya | 2026-10-23 19:07 | 20 | 4.81 | 1236748 | #1154 merged | 3 |
| run_00241K4WLB | iOS: the payment sheet ignores the system text size | SUCCEEDED | LINEAR | review | sam | 2026-10-23 16:26 | 22 | 7.21 | 1350787 | #1153 merged | 3 |
| run_00245A5L17 | Android: the wishlist loses its state on rotation | SUCCEEDED | LINEAR | review | sam | 2026-10-23 13:00 | 22 | 4.98 | 1030060 | #1152 merged | 3 |
| run_00249M69H3 | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-10-23 09:31 | 28 | 6.60 | 1417828 | #1151 merged | 3 |
| run_00253X6XWZ | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-10-23 05:33 | 22 | 6.90 | 1513728 | #1150 merged | 3 |
| run_00257Q7MCV | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-10-23 03:41 | 22 | 10.13 | 2419121 | #1149 merged | 3 |
| run_00261K8ASR | Review PR #1148: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-23 00:22 | 9 | 1.82 | 471198 | #1148 merged | 1 |
| run_00263X8N0P | Android: the order list loses its state on rotation | SUCCEEDED | LINEAR | review | priya | 2026-10-22 21:10 | 11 | 3.10 | 766419 | #1147 merged | 3 |
| run_00267Q9BGL | Add wishlist sharing | SUCCEEDED | WEB_APP | review | priya | 2026-10-22 15:44 | 29 | 12.94 | 3013696 | #1146 merged | 4 |
| run_00272QA60G | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | jonas | 2026-10-22 14:12 | 18 | 6.34 | 1168926 | #1145 merged | 3 |
| run_00276KAUGC | Review PR #1144: tighten checkout validation | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-22 10:32 | 16 | 3.02 | 693957 | #1144 merged | 1 |
| run_00278XB6OA | iOS: the profile screen ignores the system text size | SUCCEEDED | LINEAR | review | leo | 2026-10-22 07:36 | 21 | 7.25 | 1778032 | #1143 merged | 3 |
| run_00282QBV46 | Flaky test: address autocomplete debounce | SUCCEEDED | SLACK | review | priya | 2026-10-22 03:50 | 31 | 10.55 | 2008709 | #1142 merged | 3 |
| run_00286KCJK2 | Flaky test: coupon removal e2e | SUCCEEDED | SLACK | review | jonas | 2026-10-22 00:35 | 23 | 9.84 | 1984496 | #1141 merged | 3 |
| run_00290AD7ZY | Review PR #1140: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-21 20:27 | 16 | 3.64 | 715261 | #1140 merged | 1 |
| run_00292QDK7W | Flaky test: coupon removal e2e | SUCCEEDED | LINEAR | review | sam | 2026-10-21 15:37 | 26 | 6.05 | 1201596 | #1139 merged | 3 |
| run_00296KE8NS | iOS: the payment sheet clips labels at large text sizes | SUCCEEDED | LINEAR | review | priya | 2026-10-21 13:25 | 25 | 4.55 | 964905 | #1138 merged | 3 |
| run_00300AEX3O | Review PR #1137: update the onboarding copy | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-21 09:57 | 19 | 3.46 | 879482 | #1137 merged | 1 |
| run_01076K2MQ4 | Investigate failed deploy of storefront | SUCCEEDED | WEBHOOK | triage | foreman | 2026-10-21 08:52 | 23 | 3.40 | 686809 |  | 1 |
| run_00302QF9BM | Flaky test: CartRotationTest | SUCCEEDED | LINEAR | review | priya | 2026-10-21 07:38 | 11 | 3.12 | 785589 | #1136 merged | 3 |
| run_00306KFXRI | Missing translations on the product page in French | SUCCEEDED | SLACK | review | priya | 2026-10-21 01:53 | 17 | 8.47 | 1986866 | #1135 merged | 3 |
| run_00310AGM7E | Flaky test: coupon removal e2e | SUCCEEDED | LINEAR | review | leo | 2026-10-21 00:48 | 21 | 9.12 | 1962311 | #1134 merged | 3 |
| run_00314MHANA | Review PR #1133: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-20 20:10 | 17 | 3.77 | 855022 | #1133 merged | 1 |
| run_00316KHMV8 | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | priya | 2026-10-20 16:47 | 23 | 12.37 | 3188537 | #1132 merged | 3 |
| run_00320AIBB4 | Missing translations on the checkout in French | SUCCEEDED | SLACK | review | leo | 2026-10-20 14:21 | 27 | 7.46 | 1702652 | #1131 merged | 3 |
| run_00324MIZR0 | Which service owns tax calculation? | SUCCEEDED | SLACK | triage | jonas | 2026-10-20 10:08 | 9 | 2.72 | 546668 |  | 1 |
| run_01138XD5KE | Checkout regressions · trial 1 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-20 09:00 | 20 | 1.64 | 378760 |  | 0 |
| run_01169MIEZJ | Self-improvement analysis 4 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-10-20 09:00 | 9 | 1.23 | 247041 |  | 0 |
| run_00326KJBYY | Upgrade pgx in payments-api | SUCCEEDED | LINEAR | review | priya | 2026-10-20 06:43 | 25 | 8.55 | 2094154 | #1130 merged | 3 |
| run_00330AK0EU | Android: the wishlist clips labels at large text sizes | SUCCEEDED | LINEAR | review | maya | 2026-10-20 03:15 | 17 | 6.04 | 1159516 | #1129 merged | 3 |
| run_00334MKOUQ | Flaky test: refund_webhook_test | SUCCEEDED | SLACK | review | priya | 2026-10-20 00:27 | 26 | 8.78 | 2000884 | #1128 merged | 3 |
| run_00338XLDAM | Android: the profile screen clips labels at large text sizes | SUCCEEDED | LINEAR | review | leo | 2026-10-19 20:20 | 11 | 3.13 | 665885 | #1127 merged | 3 |
| run_00342QM1QI | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | maya | 2026-10-19 15:40 | 16 | 3.57 | 874225 | #1126 merged | 3 |
| run_00346KMQ6E | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-10-19 13:24 | 32 | 9.37 | 2202988 | #1125 merged | 3 |
| run_00350ANEMA | Missing translations on the checkout in German | SUCCEEDED | SLACK | review | leo | 2026-10-19 09:41 | 22 | 7.98 | 2035082 | #1124 merged | 3 |
| run_01139MDBOD | Payments reliability · trial 1 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-19 03:00 | 18 | 0.90 | 229894 |  | 0 |
| run_00360AP3Q0 | Upgrade pgx in payments-api | SUCCEEDED | SLACK | review | priya | 2026-10-19 02:16 | 23 | 5.57 | 1246630 | #1123 merged | 3 |
| run_00364MPS5W | Flaky test: refund_webhook_test | SUCCEEDED | SLACK | review | jonas | 2026-10-18 19:43 | 17 | 4.74 | 1177240 | #1122 merged | 3 |
| run_00368XQGLS | How are refunds reconciled with payouts? | CANCELLED | SLACK | triage | leo | 2026-10-18 14:38 | 12 | 3.52 | 704630 |  | 1 |
| run_00370AQSTQ | iOS: the wishlist clips labels at large text sizes | SUCCEEDED | LINEAR | review | priya | 2026-10-18 06:24 | 25 | 3.87 | 832828 | #1121 merged | 3 |
| run_00374MRH9M | Add gift messages at checkout | SUCCEEDED | LINEAR | review | maya | 2026-10-18 02:18 | 28 | 11.45 | 2963753 | #1120 merged | 4 |
| run_01140ADHSC | Checkout regressions · trial 2 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-17 21:00 | 16 | 3.18 | 748400 |  | 0 |
| run_00379MSBTH | Review PR #1119: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-17 16:23 | 19 | 1.79 | 335493 | #1119 merged | 1 |
| run_00381KSO1F | Review PR #1118: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-17 07:30 | 18 | 3.24 | 739796 | #1118 merged | 1 |
| run_00383XT09D | Upgrade Kotlin in mobile-app | SUCCEEDED | LINEAR | review | leo | 2026-10-17 02:55 | 16 | 3.81 | 867444 | #1117 merged | 3 |
| run_00387QTOP9 | iOS: the search results loses its state on rotation | SUCCEEDED | LINEAR | review | leo | 2026-10-16 21:53 | 24 | 5.39 | 1396569 | #1116 merged | 3 |
| run_01141KDNWB | Payments reliability · trial 2 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-16 15:00 | 9 | 2.49 | 647237 |  | 0 |
| run_00391KUD55 | Missing translations on the checkout in Dutch | SUCCEEDED | SLACK | review | leo | 2026-10-16 10:52 | 19 | 6.38 | 1160839 | #1115 merged | 3 |
| run_00395AV1L1 | Missing translations on the order history in Polish | SUCCEEDED | SLACK | review | sam | 2026-10-16 06:49 | 18 | 6.64 | 1302911 | #1114 merged | 3 |
| run_00399MVQ0X | Missing translations on the returns flow in Italian | SUCCEEDED | SLACK | review | sam | 2026-10-15 22:58 | 27 | 7.83 | 1739286 | #1113 merged | 3 |
| run_00403XWEGT | Document the mobile release checklist | SUCCEEDED | SLACK | triage | jonas | 2026-10-15 18:03 | 15 | 2.34 | 591111 |  | 1 |
| run_00405AWQOR | Flaky test: CheckoutSummary renders tax lines | SUCCEEDED | LINEAR | review | jonas | 2026-10-15 09:26 | 21 | 6.86 | 1307213 | #1112 merged | 3 |
| run_01142QDU0A | Checkout regressions · trial 3 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-15 09:00 | 19 | 1.72 | 360739 |  | 0 |
| run_00409MXF4N | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-10-15 01:41 | 30 | 8.79 | 1594142 | #1111 merged | 3 |
| run_00413XY3KJ | Add low-stock badges on the product page | SUCCEEDED | WEB_APP | review | jonas | 2026-10-14 20:53 | 27 | 12.57 | 2744150 | #1110 merged | 4 |
| run_00418XYY4E | Missing translations on the product page in Polish | SUCCEEDED | SLACK | review | jonas | 2026-10-14 10:24 | 29 | 10.44 | 2651310 | #1109 merged | 3 |
| run_00422QZMKA | Document the payments retry policy | SUCCEEDED | SLACK | triage | sam | 2026-10-14 06:38 | 15 | 2.33 | 520120 |  | 1 |
| run_01143XE049 | Payments reliability · trial 3 | FAILED | BENCHMARK_TRIAL | implement | maya | 2026-10-14 03:00 | 18 | 2.42 | 458674 |  | 0 |
| run_00424MZYS8 | Add reorder from order history | SUCCEEDED | LINEAR | review | jonas | 2026-10-13 21:04 | 29 | 15.45 | 3178950 | #1108 merged | 4 |
| run_00429M0TC3 | Upgrade stripe-go in payments-api | SUCCEEDED | LINEAR | review | priya | 2026-10-13 15:00 | 12 | 4.86 | 1016095 | #1107 merged | 3 |
| run_00433X1HRZ | How does the feature flag service pick variants? | SUCCEEDED | SLACK | triage | maya | 2026-10-13 07:15 | 12 | 2.32 | 525510 |  | 1 |
| run_00435A1TZX | Add reorder from order history | SUCCEEDED | WEB_APP | review | maya | 2026-10-13 01:21 | 30 | 17.94 | 4491482 | #1106 merged | 4 |
| run_01144ME688 | Checkout regressions · trial 4 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-12 21:00 | 13 | 0.98 | 232235 |  | 0 |
| run_00440A2OJS | Which service owns tax calculation? | SUCCEEDED | SLACK | triage | jonas | 2026-10-12 20:37 | 20 | 2.78 | 586112 |  | 1 |
| run_01074M2AI6 | Weekly engineering recap, 2026-10-12 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-10-12 15:00 | 24 | 1.58 | 295901 |  | 1 |
| run_00442Q30RQ | Improve load time of the home page | SUCCEEDED | LINEAR | review | maya | 2026-10-12 13:32 | 18 | 6.29 | 1324720 | #1105 merged | 3 |
| run_00446K3P7M | Review PR #1104: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-12 07:04 | 17 | 1.90 | 453621 | #1104 merged | 1 |
| run_00448X41FK | Review PR #1103: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-11 21:43 | 11 | 2.48 | 629166 | #1103 merged | 1 |
| run_01145AECC7 | Payments reliability · trial 4 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-11 15:00 | 13 | 2.42 | 517580 |  | 0 |
| run_00450A4DNI | iOS: the wishlist clips labels at large text sizes | SUCCEEDED | LINEAR | review | sam | 2026-10-11 12:24 | 30 | 7.45 | 1656290 | #1102 merged | 3 |
| run_00454M523E | Review PR #1101: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-11 05:22 | 9 | 1.68 | 348106 | #1101 merged | 1 |
| run_00456K5EBC | Missing translations on the product page in Swedish | SUCCEEDED | SLACK | review | sam | 2026-10-11 01:16 | 21 | 4.85 | 987546 | #1100 merged | 3 |
| run_00460A62R8 | iOS: the profile screen ignores the system text size | SUCCEEDED | LINEAR | review | jonas | 2026-10-10 15:14 | 15 | 5.92 | 1287279 | #1099 merged | 3 |
| run_00464M6R74 | How does the feature flag service pick variants? | SUCCEEDED | SLACK | triage | sam | 2026-10-10 12:54 | 18 | 2.88 | 529314 |  | 1 |
| run_01146KEIG6 | Checkout regressions · trial 5 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-10 09:00 | 22 | 1.96 | 373500 |  | 0 |
| run_00466K73F2 | Upgrade zod in storefront | SUCCEEDED | SLACK | review | leo | 2026-10-10 01:33 | 23 | 3.66 | 674286 | #1098 merged | 3 |
| run_00470A7RUY | Add gift messages at checkout | SUCCEEDED | WEB_APP | review | priya | 2026-10-09 17:49 | 49 | 24.38 | 4528868 | #1097 merged | 4 |
| run_00475A8MET | iOS: the profile screen clips labels at large text sizes | SUCCEEDED | LINEAR | review | leo | 2026-10-09 12:06 | 26 | 6.22 | 1536482 | #1096 merged | 3 |
| run_00479M9AUP | Which service owns tax calculation? | SUCCEEDED | SLACK | triage | jonas | 2026-10-09 06:07 | 18 | 2.92 | 631800 |  | 1 |
| run_01147QEOK5 | Payments reliability · trial 5 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-09 03:00 | 11 | 1.90 | 441003 |  | 0 |
| run_00481K9N2N | Review PR #1095: add order export tests | CANCELLED | GITHUB_WEBHOOK | triage | foreman | 2026-10-08 23:40 | 10 | 2.28 | 420507 |  | 1 |
| run_00483X9ZAL | Upgrade stripe-go in payments-api | SUCCEEDED | LINEAR | review | maya | 2026-10-08 15:23 | 30 | 7.25 | 1827777 | #1094 merged | 3 |
| run_01170AIL3I | Self-improvement analysis 5 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-10-08 09:00 | 9 | 1.03 | 201215 |  | 0 |
| run_00487QANQH | iOS: the order list ignores the system text size | SUCCEEDED | LINEAR | review | maya | 2026-10-08 07:38 | 18 | 5.46 | 1190237 | #1093 merged | 3 |
| run_00491KBC6D | Add wishlist sharing | SUCCEEDED | WEB_APP | review | priya | 2026-10-08 00:13 | 40 | 23.88 | 4824169 | #1092 merged | 4 |
| run_01148XEUO4 | Checkout regressions · trial 6 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-07 21:00 | 18 | 1.05 | 217034 |  | 0 |
| run_00496KC6Q8 | Missing translations on the order history in Swedish | SUCCEEDED | SLACK | review | maya | 2026-10-07 17:30 | 28 | 10.47 | 2276775 | #1091 merged | 3 |
| run_00500ACV64 | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | jonas | 2026-10-07 15:02 | 19 | 5.65 | 1057964 | #1090 merged | 3 |
| run_00504MDJM0 | Upgrade grpc-go in payments-api | SUCCEEDED | SLACK | review | jonas | 2026-10-07 04:00 | 26 | 5.80 | 1506638 | #1089 merged | 3 |
| run_00508XE81W | iOS: the profile screen ignores the system text size | SUCCEEDED | LINEAR | review | sam | 2026-10-07 00:39 | 22 | 9.69 | 1782795 | #1088 merged | 3 |
| run_01149MF0S3 | Payments reliability · trial 6 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-06 15:00 | 15 | 0.84 | 197535 |  | 0 |
| run_00512QEWHS | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-10-06 13:06 | 35 | 12.81 | 2883696 | #1087 merged | 3 |
| run_00516KFKXO | Upgrade pgx in payments-api | SUCCEEDED | LINEAR | review | priya | 2026-10-06 09:54 | 25 | 4.48 | 968512 | #1086 merged | 3 |
| run_00520AG9DK | Review PR #1085: update the onboarding copy | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-06 01:00 | 16 | 2.39 | 595459 | #1085 merged | 1 |
| run_00522QGLLI | Document the payments retry policy | SUCCEEDED | SLACK | triage | leo | 2026-10-05 17:12 | 18 | 2.38 | 551659 |  | 1 |
| run_01072Q1YA8 | Weekly engineering recap, 2026-10-05 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-10-05 15:00 | 18 | 1.37 | 284135 |  | 1 |
| run_00524MGXTG | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | priya | 2026-10-05 11:19 | 28 | 10.73 | 1965396 | #1084 merged | 3 |
| run_01150AF6W2 | Checkout regressions · trial 7 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-05 09:00 | 22 | 2.69 | 542607 |  | 0 |
| run_00528XHM9C | Review PR #1083: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-05 05:25 | 9 | 2.06 | 493065 | #1083 merged | 1 |
| run_00530AHYHA | iOS: the wishlist loses its state on rotation | SUCCEEDED | LINEAR | review | maya | 2026-10-04 20:24 | 24 | 8.78 | 1981184 | #1082 merged | 3 |
| run_00534MIMX6 | Review PR #1081: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-04 16:55 | 18 | 1.77 | 395836 | #1081 merged | 1 |
| run_00536KIZ54 | Which service owns tax calculation? | CANCELLED | SLACK | triage | leo | 2026-10-04 04:44 | 19 | 3.89 | 981520 |  | 1 |
| run_01151KFD01 | Payments reliability · trial 7 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-04 03:00 | 18 | 3.12 | 740198 |  | 0 |
| run_00538XJBD2 | Missing translations on the returns flow in Polish | SUCCEEDED | SLACK | review | leo | 2026-10-04 01:51 | 28 | 7.94 | 1649259 | #1080 merged | 3 |
| run_00542QJZSY | Missing translations on the order history in Dutch | CANCELLED | SLACK | triage | priya | 2026-10-03 16:05 | 26 | 6.21 | 1192619 |  | 1 |
| run_00544MKC0W | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | jonas | 2026-10-03 09:23 | 16 | 3.37 | 796257 | #1078 merged | 3 |
| run_00548XL0GS | Review PR #1077: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-03 01:02 | 19 | 2.27 | 575736 | #1077 merged | 1 |
| run_01152QFJ40 | Checkout regressions · trial 8 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-02 21:00 | 16 | 1.51 | 334890 |  | 0 |
| run_00550ALCOQ | Review PR #1076: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-10-02 20:35 | 20 | 1.80 | 371079 | #1076 merged | 1 |
| run_00552QLOWO | Missing translations on the account settings in German | SUCCEEDED | SLACK | review | jonas | 2026-10-02 12:56 | 25 | 5.91 | 1456357 | #1075 merged | 3 |
| run_00556KMDCK | Android: the search results loses its state on rotation | SUCCEEDED | LINEAR | review | priya | 2026-10-02 09:09 | 27 | 6.63 | 1444107 | #1074 merged | 3 |
| run_00560AN1SG | Upgrade pgx in payments-api | SUCCEEDED | SLACK | review | priya | 2026-10-01 21:13 | 24 | 5.00 | 1224209 | #1073 merged | 3 |
| run_00564MNQ8C | Improve load time of the home page | SUCCEEDED | LINEAR | review | leo | 2026-10-01 16:38 | 26 | 6.48 | 1419920 | #1072 merged | 3 |
| run_01153XFP7Z | Payments reliability · trial 8 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-10-01 15:00 | 20 | 1.48 | 289931 |  | 0 |
| run_00568XOEO8 | Upgrade vite in storefront | SUCCEEDED | LINEAR | review | jonas | 2026-10-01 10:27 | 20 | 6.01 | 1388989 | #1071 merged | 3 |
| run_00572QP344 | Android: the wishlist clips labels at large text sizes | SUCCEEDED | LINEAR | review | leo | 2026-10-01 00:27 | 18 | 5.74 | 1420358 | #1070 merged | 3 |
| run_00576KPRK0 | How does the feature flag service pick variants? | SUCCEEDED | SLACK | implement | priya | 2026-09-30 20:14 | 14 | 3.52 | 674176 |  | 2 |
| run_00579MQ9VX | Upgrade vite in storefront | SUCCEEDED | LINEAR | review | sam | 2026-09-30 11:08 | 17 | 5.71 | 1421416 | #1069 merged | 3 |
| run_01171KIR7H | Self-improvement analysis 6 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-09-30 09:00 | 23 | 0.74 | 145776 |  | 0 |
| run_01154MFVBY | Checkout regressions · trial 9 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-30 09:00 | 18 | 1.98 | 467701 |  | 0 |
| run_00583XQYBT | Review PR #1068: update the onboarding copy | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-30 06:30 | 21 | 3.16 | 606891 | #1068 merged | 1 |
| run_00585ARAJR | Flaky test: address autocomplete debounce | SUCCEEDED | SLACK | review | sam | 2026-09-30 00:02 | 22 | 9.60 | 1925225 | #1067 merged | 3 |
| run_00589MRYZN | Review PR #1066: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-29 17:51 | 21 | 3.57 | 659421 | #1066 merged | 1 |
| run_00591KSB7L | Add wishlist sharing | SUCCEEDED | WEB_APP | review | sam | 2026-09-29 10:18 | 34 | 15.61 | 3571718 | #1065 merged | 4 |
| run_00596KT5RG | Add Apple Pay express checkout | SUCCEEDED | LINEAR | review | jonas | 2026-09-29 04:06 | 28 | 17.07 | 4323761 | #1064 merged | 4 |
| run_01155AG1FX | Payments reliability · trial 9 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-29 03:00 | 25 | 2.78 | 628648 |  | 0 |
| run_00601KU0BB | Missing translations on the product page in Swedish | SUCCEEDED | SLACK | review | jonas | 2026-09-28 17:02 | 21 | 7.84 | 1539528 | #1063 merged | 3 |
| run_01070A1M2A | Weekly engineering recap, 2026-09-28 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-09-28 15:00 | 12 | 1.22 | 219783 |  | 1 |
| run_00605AUOR7 | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | maya | 2026-09-28 11:55 | 25 | 6.25 | 1556339 | #1062 merged | 3 |
| run_00609MVD73 | Missing translations on the checkout in German | SUCCEEDED | SLACK | review | priya | 2026-09-28 02:31 | 23 | 10.45 | 2252058 | #1061 merged | 3 |
| run_01156KG7JW | Checkout regressions · trial 10 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-27 21:00 | 21 | 0.82 | 183149 |  | 0 |
| run_00613XW1MZ | Android: the wishlist ignores the system text size | SUCCEEDED | LINEAR | review | maya | 2026-09-27 19:05 | 19 | 8.61 | 1634435 | #1060 merged | 3 |
| run_00617QWQ2V | Review PR #1059: tighten checkout validation | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-27 17:08 | 23 | 1.50 | 285956 | #1059 merged | 1 |
| run_01172QIXBG | Self-improvement analysis 7 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-09-27 09:00 | 22 | 0.76 | 176476 |  | 0 |
| run_00619MX2AT | Improve load time of the search page | SUCCEEDED | LINEAR | review | priya | 2026-09-27 07:15 | 27 | 7.07 | 1346423 | #1058 merged | 3 |
| run_00623XXQQP | Review PR #1057: update the onboarding copy | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-26 23:23 | 12 | 2.06 | 374329 | #1057 merged | 1 |
| run_00625AY2YN | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-09-26 16:37 | 31 | 11.80 | 2962819 | #1056 merged | 3 |
| run_01157QGDNV | Payments reliability · trial 10 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-26 15:00 | 15 | 0.80 | 191250 |  | 0 |
| run_00629MYREJ | Android: the payment sheet clips labels at large text sizes | SUCCEEDED | LINEAR | review | maya | 2026-09-26 08:17 | 12 | 4.14 | 850940 | #1055 merged | 3 |
| run_00633XZFUF | Missing translations on the order history in Polish | SUCCEEDED | SLACK | review | maya | 2026-09-26 04:10 | 22 | 5.28 | 1372225 | #1054 merged | 3 |
| run_00637Q04AB | Missing translations on the gift cards in Dutch | SUCCEEDED | SLACK | review | priya | 2026-09-25 17:58 | 28 | 8.16 | 1657096 | #1053 merged | 3 |
| run_00641K0SQ7 | iOS: the payment sheet loses its state on rotation | SUCCEEDED | LINEAR | review | priya | 2026-09-25 13:00 | 21 | 6.87 | 1508820 | #1052 merged | 3 |
| run_01158XGJRU | Checkout regressions · trial 11 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-25 09:00 | 20 | 3.04 | 637125 |  | 0 |
| run_00645A1H63 | Upgrade Alamofire in mobile-app | SUCCEEDED | SLACK | review | sam | 2026-09-25 06:39 | 17 | 3.21 | 697241 | #1051 merged | 3 |
| run_00649M25LZ | Missing translations on the account settings in Swedish | SUCCEEDED | SLACK | review | leo | 2026-09-24 21:40 | 11 | 4.54 | 906463 | #1050 merged | 3 |
| run_00653X2U1V | iOS: the order list clips labels at large text sizes | SUCCEEDED | LINEAR | review | leo | 2026-09-24 13:58 | 14 | 5.26 | 1364402 | #1049 merged | 3 |
| run_00657Q3IHR | Missing translations on the order history in German | SUCCEEDED | SLACK | review | leo | 2026-09-24 09:18 | 26 | 6.31 | 1538492 | #1048 merged | 3 |
| run_00661K46XN | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | leo | 2026-09-24 04:48 | 34 | 11.63 | 2367911 | #1047 merged | 3 |
| run_01159MGPVT | Payments reliability · trial 11 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-24 03:00 | 23 | 2.05 | 368956 |  | 0 |
| run_00665A4VDJ | Flaky test: currency_rounding_test | SUCCEEDED | SLACK | review | leo | 2026-09-23 17:08 | 15 | 3.81 | 779550 | #1046 merged | 3 |
| run_00669M5JTF | Add size guide on the product page | SUCCEEDED | LINEAR | review | leo | 2026-09-23 12:27 | 27 | 13.19 | 2433938 | #1045 merged | 4 |
| run_00674M6EDA | Review PR #1044: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-23 08:20 | 23 | 3.14 | 683815 | #1044 merged | 1 |
| run_00676K6QL8 | Review PR #1043: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-22 22:47 | 16 | 1.36 | 351285 | #1043 merged | 1 |
| run_01160AGVZS | Checkout regressions · trial 12 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-22 21:00 | 15 | 1.61 | 339322 |  | 0 |
| run_00678X72T6 | Missing translations on the order history in German | SUCCEEDED | SLACK | review | leo | 2026-09-22 15:05 | 16 | 5.31 | 1061571 | #1042 merged | 3 |
| run_00682Q7R92 | Missing translations on the product page in Polish | SUCCEEDED | SLACK | review | leo | 2026-09-22 09:01 | 30 | 7.57 | 1636411 | #1041 merged | 3 |
| run_00686K8FOY | iOS: the wishlist ignores the system text size | SUCCEEDED | LINEAR | review | sam | 2026-09-22 01:32 | 20 | 5.75 | 1249276 | #1040 merged | 3 |
| run_00690A944U | Add reorder from order history | SUCCEEDED | WEB_APP | review | jonas | 2026-09-21 19:15 | 32 | 15.13 | 3460807 | #1039 merged | 4 |
| run_01068X19UC | Weekly engineering recap, 2026-09-21 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-09-21 15:00 | 11 | 1.79 | 333586 |  | 1 |
| run_01161KH23R | Payments reliability · trial 12 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-21 15:00 | 13 | 0.84 | 193892 |  | 0 |
| run_00695A9YOP | Improve load time of the search page | CANCELLED | LINEAR | triage | jonas | 2026-09-21 14:15 | 14 | 6.86 | 1722363 |  | 1 |
| run_00697QAAWN | Improve load time of the search page | SUCCEEDED | LINEAR | review | leo | 2026-09-21 04:08 | 27 | 7.98 | 1677197 | #1037 merged | 3 |
| run_00701KAZCJ | Upgrade Alamofire in mobile-app | SUCCEEDED | LINEAR | review | leo | 2026-09-20 19:53 | 18 | 4.64 | 1028762 | #1036 merged | 3 |
| run_00705ABNSF | iOS: the wishlist ignores the system text size | SUCCEEDED | LINEAR | review | leo | 2026-09-20 12:02 | 19 | 6.12 | 1426708 | #1035 merged | 3 |
| run_00709MCC8B | Review PR #1034: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-20 09:40 | 19 | 3.32 | 759377 | #1034 merged | 1 |
| run_01162QH87Q | Checkout regressions · trial 13 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-20 09:00 | 23 | 2.41 | 481042 |  | 0 |
| run_00711KCOG9 | Missing translations on the product page in Polish | SUCCEEDED | SLACK | review | sam | 2026-09-20 02:33 | 21 | 6.59 | 1611201 | #1033 merged | 3 |
| run_00715ADCW5 | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | sam | 2026-09-19 18:45 | 17 | 6.77 | 1369073 | #1032 merged | 3 |
| run_00719ME1C1 | Flaky test: CheckoutSummary renders tax lines | SUCCEEDED | SLACK | review | jonas | 2026-09-19 08:02 | 26 | 7.49 | 1442436 | #1031 merged | 3 |
| run_00723XEPRX | Review PR #1030: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-19 04:37 | 23 | 3.28 | 612393 | #1030 merged | 1 |
| run_01163XHEBP | Payments reliability · trial 13 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-19 03:00 | 22 | 2.66 | 491798 |  | 0 |
| run_00725AF1ZV | Flaky test: CheckoutSummary renders tax lines | SUCCEEDED | SLACK | review | maya | 2026-09-18 20:34 | 27 | 5.11 | 1236093 | #1029 merged | 3 |
| run_00729MFQFR | Flaky test: CartRotationTest | SUCCEEDED | SLACK | review | sam | 2026-09-18 11:32 | 24 | 9.40 | 2037381 | #1028 merged | 3 |
| run_00733XGEVN | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-09-18 06:07 | 29 | 7.80 | 1740968 | #1027 merged | 3 |
| run_00737QH3BJ | Review PR #1026: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-17 23:16 | 18 | 1.05 | 255400 | #1026 merged | 1 |
| run_01164MHKFO | Checkout regressions · trial 14 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-17 21:00 | 9 | 1.74 | 348950 |  | 0 |
| run_00739MHFJH | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | priya | 2026-09-17 18:42 | 31 | 7.88 | 1748910 | #1025 merged | 3 |
| run_00743XI3ZD | Android: the search results clips labels at large text sizes | SUCCEEDED | LINEAR | review | maya | 2026-09-17 10:41 | 28 | 6.88 | 1764507 | #1024 merged | 3 |
| run_00747QISF9 | Android: the payment sheet ignores the system text size | SUCCEEDED | LINEAR | review | maya | 2026-09-17 04:38 | 30 | 7.30 | 1463146 | #1023 merged | 3 |
| run_00751KJGV5 | Missing translations on the product page in French | SUCCEEDED | SLACK | review | leo | 2026-09-16 20:34 | 22 | 9.52 | 1716407 | #1022 merged | 3 |
| run_01165AHQJN | Payments reliability · trial 14 | SUCCEEDED | BENCHMARK_TRIAL | implement | maya | 2026-09-16 15:00 | 17 | 1.53 | 278672 |  | 0 |
| run_00755AK5B1 | Missing translations on the order history in Dutch | SUCCEEDED | SLACK | review | priya | 2026-09-16 10:14 | 17 | 7.49 | 1786685 | #1021 merged | 3 |
| run_00759MKTQX | Review PR #1020: tighten checkout validation | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-16 07:45 | 23 | 3.68 | 749945 | #1020 merged | 1 |
| run_00761KL5YV | Improve load time of the home page | SUCCEEDED | LINEAR | review | priya | 2026-09-16 01:25 | 20 | 7.40 | 1362648 | #1019 merged | 3 |
| run_00765ALUER | iOS: the payment sheet clips labels at large text sizes | SUCCEEDED | LINEAR | review | jonas | 2026-09-15 15:19 | 31 | 9.09 | 2103491 | #1018 merged | 3 |
| run_00769MMIUN | Android: the wishlist ignores the system text size | SUCCEEDED | LINEAR | review | jonas | 2026-09-15 09:12 | 18 | 9.07 | 2305742 | #1017 merged | 3 |
| run_00773XN7AJ | Flaky test: refund_webhook_test | SUCCEEDED | SLACK | review | leo | 2026-09-15 03:02 | 30 | 9.32 | 1939466 | #1016 merged | 3 |
| run_00777QNVQF | Add reorder from order history | SUCCEEDED | LINEAR | review | leo | 2026-09-14 19:18 | 27 | 12.66 | 2726703 | #1015 merged | 4 |
| run_01066K0XME | Weekly engineering recap, 2026-09-14 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-09-14 15:00 | 22 | 1.42 | 359513 |  | 1 |
| run_00782QOQAA | Which service owns tax calculation? | SUCCEEDED | SLACK | implement | sam | 2026-09-14 09:53 | 20 | 3.65 | 771914 |  | 2 |
| run_00785AP8M7 | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | priya | 2026-09-14 02:45 | 30 | 10.25 | 1908191 | #1014 merged | 3 |
| run_00789MPX23 | Document the payments retry policy | SUCCEEDED | SLACK | triage | jonas | 2026-09-13 20:21 | 23 | 3.51 | 884505 |  | 1 |
| run_00791KQ9A1 | Add reorder from order history | SUCCEEDED | WEB_APP | review | jonas | 2026-09-13 13:17 | 37 | 14.03 | 2551911 | #1013 merged | 4 |
| run_00796KR3TW | Upgrade grpc-go in payments-api | SUCCEEDED | SLACK | review | leo | 2026-09-13 07:44 | 24 | 8.62 | 1830347 | #1012 merged | 3 |
| run_00800ARS9S | Upgrade zod in storefront | SUCCEEDED | SLACK | review | jonas | 2026-09-12 22:56 | 16 | 3.14 | 779255 | #1011 merged | 3 |
| run_00804MSGPO | Missing translations on the checkout in Dutch | SUCCEEDED | SLACK | review | jonas | 2026-09-12 20:27 | 19 | 5.84 | 1494142 | #1010 merged | 3 |
| run_00808XT55K | iOS: the wishlist loses its state on rotation | SUCCEEDED | LINEAR | review | sam | 2026-09-12 12:54 | 16 | 7.97 | 1560125 | #1009 merged | 3 |
| run_01173XJ3FF | Self-improvement analysis 8 | SUCCEEDED | SELF_IMPROVEMENT | review | foreman | 2026-09-12 09:00 | 22 | 1.53 | 297695 |  | 0 |
| run_00812QTTLG | Improve load time of the search page | SUCCEEDED | LINEAR | review | jonas | 2026-09-12 02:10 | 26 | 6.70 | 1733727 | #1008 merged | 3 |
| run_00816KUI1C | Missing translations on the account settings in Polish | SUCCEEDED | SLACK | review | leo | 2026-09-11 23:24 | 17 | 8.12 | 1776529 | #1007 merged | 3 |
| run_00820AV6H8 | Improve load time of the checkout page | CANCELLED | LINEAR | triage | sam | 2026-09-11 15:47 | 29 | 7.37 | 1401356 |  | 1 |
| run_00822QVIP6 | Flaky test: coupon removal e2e | SUCCEEDED | LINEAR | review | priya | 2026-09-11 09:37 | 19 | 7.64 | 1664419 | #1005 merged | 3 |
| run_00826KW752 | Android: the order list clips labels at large text sizes | SUCCEEDED | LINEAR | review | leo | 2026-09-10 23:26 | 16 | 8.17 | 1961910 | #1004 merged | 3 |
| run_00830AWVKY | Missing translations on the checkout in Polish | SUCCEEDED | SLACK | review | leo | 2026-09-10 16:49 | 26 | 4.84 | 944424 | #1003 merged | 3 |
| run_00834MXK0U | Flaky test: refund_webhook_test | SUCCEEDED | LINEAR | review | jonas | 2026-09-10 11:47 | 22 | 4.02 | 839860 | #1002 merged | 3 |
| run_00838XY8GQ | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | maya | 2026-09-10 02:11 | 23 | 6.40 | 1555324 | #1001 merged | 3 |
| run_00842QYWWM | Missing translations on the gift cards in Italian | SUCCEEDED | SLACK | review | sam | 2026-09-09 21:37 | 27 | 6.67 | 1480747 | #1000 merged | 3 |
| run_00846KZLCI | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | maya | 2026-09-09 14:37 | 23 | 12.68 | 2558678 | #999 merged | 3 |
| run_00850A09SE | Android: the order list loses its state on rotation | SUCCEEDED | LINEAR | review | maya | 2026-09-09 08:02 | 21 | 4.42 | 1006856 | #998 merged | 3 |
| run_00854M0Y8A | Missing translations on the checkout in Swedish | SUCCEEDED | SLACK | review | jonas | 2026-09-09 00:47 | 18 | 4.30 | 783414 | #997 merged | 3 |
| run_00858X1MO6 | Webhook invoice.finalized events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-09-08 15:52 | 23 | 7.44 | 1508878 | #996 merged | 3 |
| run_00862Q2B42 | Android: the search results clips labels at large text sizes | SUCCEEDED | LINEAR | review | maya | 2026-09-08 07:29 | 18 | 6.45 | 1443663 | #995 merged | 3 |
| run_00866K2ZJY | Document the mobile release checklist | SUCCEEDED | SLACK | implement | sam | 2026-09-08 03:39 | 12 | 3.90 | 711179 |  | 2 |
| run_00869M3HVV | Missing translations on the gift cards in Swedish | SUCCEEDED | SLACK | review | maya | 2026-09-07 20:49 | 18 | 5.55 | 1165146 | #994 merged | 3 |
| run_01064M0LEG | Weekly engineering recap, 2026-09-07 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-09-07 15:00 | 24 | 1.74 | 395272 |  | 1 |
| run_00873X46BR | Upgrade zod in storefront | SUCCEEDED | SLACK | review | leo | 2026-09-07 11:35 | 18 | 3.62 | 868809 | #993 merged | 3 |
| run_00877Q4URN | Flaky test: CheckoutSummary renders tax lines | SUCCEEDED | LINEAR | review | maya | 2026-09-07 03:17 | 24 | 10.38 | 2663024 | #992 merged | 3 |
| run_00881K5J7J | Upgrade vite in storefront | SUCCEEDED | SLACK | review | leo | 2026-09-06 19:17 | 18 | 5.45 | 1403760 | #991 merged | 3 |
| run_00885A67NF | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-09-06 17:13 | 30 | 7.73 | 1660549 | #990 merged | 3 |
| run_00889M6W3B | Improve load time of the home page | SUCCEEDED | LINEAR | review | leo | 2026-09-06 07:05 | 22 | 6.79 | 1261319 | #989 merged | 3 |
| run_00893X7KJ7 | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | sam | 2026-09-06 02:10 | 23 | 8.91 | 2303492 | #988 merged | 3 |
| run_00897Q88Z3 | Add low-stock badges on the product page | SUCCEEDED | LINEAR | review | priya | 2026-09-05 18:36 | 39 | 20.61 | 5036305 | #987 merged | 4 |
| run_00902Q93IY | Missing translations on the checkout in Italian | SUCCEEDED | SLACK | review | leo | 2026-09-05 09:02 | 23 | 7.39 | 1475897 | #986 merged | 3 |
| run_00906K9RYU | Upgrade pgx in payments-api | SUCCEEDED | LINEAR | review | priya | 2026-09-05 02:55 | 15 | 4.35 | 1104579 | #985 merged | 3 |
| run_00910AAGEQ | Improve load time of the home page | SUCCEEDED | LINEAR | review | priya | 2026-09-04 18:15 | 27 | 5.22 | 959132 | #984 merged | 3 |
| run_00914MB4UM | Upgrade react-router in storefront | SUCCEEDED | SLACK | review | priya | 2026-09-04 13:33 | 20 | 5.24 | 1158276 | #983 merged | 3 |
| run_00918XBTAI | Improve load time of the home page | SUCCEEDED | LINEAR | review | sam | 2026-09-04 04:22 | 22 | 5.60 | 1060814 | #982 merged | 3 |
| run_00922QCHQE | Which service owns tax calculation? | SUCCEEDED | SLACK | implement | priya | 2026-09-03 23:33 | 10 | 2.23 | 499025 |  | 2 |
| run_00925AD02B | Missing translations on the returns flow in Swedish | SUCCEEDED | SLACK | review | sam | 2026-09-03 19:33 | 26 | 6.84 | 1273153 | #981 merged | 3 |
| run_00929MDOI7 | Flaky test: refund_webhook_test | SUCCEEDED | LINEAR | review | jonas | 2026-09-03 09:57 | 26 | 10.53 | 2614690 | #980 merged | 3 |
| run_00933XECY3 | Review PR #979: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-03 05:36 | 14 | 1.17 | 280373 | #979 merged | 1 |
| run_00935AEP61 | How are refunds reconciled with payouts? | SUCCEEDED | SLACK | implement | maya | 2026-09-02 22:11 | 13 | 2.49 | 468949 |  | 2 |
| run_00938XF7HY | Review PR #978: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-09-02 12:45 | 21 | 2.98 | 653468 | #978 merged | 1 |
| run_00940AFJPW | Upgrade Alamofire in mobile-app | SUCCEEDED | SLACK | review | sam | 2026-09-02 04:42 | 25 | 8.29 | 2030916 | #977 merged | 3 |
| run_00944MG85S | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | priya | 2026-09-02 00:17 | 22 | 6.90 | 1636968 | #976 merged | 3 |
| run_00948XGWLO | Upgrade Alamofire in mobile-app | SUCCEEDED | LINEAR | review | priya | 2026-09-01 13:32 | 20 | 3.20 | 581341 | #975 merged | 3 |
| run_00952QHL1K | Android: the payment sheet clips labels at large text sizes | SUCCEEDED | LINEAR | review | jonas | 2026-09-01 10:55 | 16 | 4.27 | 850590 | #974 merged | 3 |
| run_00956KI9HG | iOS: the payment sheet ignores the system text size | SUCCEEDED | LINEAR | review | sam | 2026-09-01 03:12 | 24 | 9.29 | 2357577 | #973 merged | 3 |
| run_00960AIXXC | Upgrade grpc-go in payments-api | SUCCEEDED | LINEAR | review | jonas | 2026-08-31 21:40 | 23 | 6.28 | 1478587 | #972 merged | 3 |
| run_01062Q096I | Weekly engineering recap, 2026-08-31 | SUCCEEDED | SCHEDULED | triage | foreman | 2026-08-31 15:00 | 12 | 2.08 | 412198 |  | 1 |
| run_00964MJMD8 | iOS: the profile screen loses its state on rotation | SUCCEEDED | LINEAR | review | priya | 2026-08-31 11:34 | 28 | 7.32 | 1841491 | #971 merged | 3 |
| run_00968XKAT4 | Flaky test: refund_webhook_test | SUCCEEDED | LINEAR | review | sam | 2026-08-31 06:47 | 21 | 4.46 | 892725 | #970 merged | 3 |
| run_00972QKZ90 | Review PR #969: add order export tests | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-08-31 00:19 | 12 | 2.13 | 473008 | #969 merged | 1 |
| run_00974MLBGY | Add size guide on the product page | SUCCEEDED | WEB_APP | review | priya | 2026-08-30 15:23 | 33 | 14.89 | 3859217 | #968 merged | 4 |
| run_00979MM60T | Webhook charge.disputed events arrive out of order | SUCCEEDED | SLACK | review | leo | 2026-08-30 06:59 | 27 | 10.21 | 2369653 | #967 merged | 3 |
| run_00983XMUGP | Improve load time of the checkout page | SUCCEEDED | LINEAR | review | maya | 2026-08-30 03:12 | 20 | 5.60 | 1444433 | #966 merged | 3 |
| run_00987QNIWL | Add wishlist sharing | SUCCEEDED | WEB_APP | review | priya | 2026-08-29 16:22 | 28 | 13.61 | 3383509 | #965 merged | 4 |
| run_00992QODGG | Upgrade stripe-go in payments-api | SUCCEEDED | SLACK | review | priya | 2026-08-29 11:25 | 16 | 7.78 | 1756617 | #964 merged | 3 |
| run_00996KP1WC | Flaky test: coupon removal e2e | SUCCEEDED | SLACK | review | maya | 2026-08-29 02:27 | 26 | 8.56 | 2134072 | #963 merged | 3 |
| run_01000APQC8 | Webhook charge.captured events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-08-28 22:04 | 30 | 9.98 | 1890199 | #962 merged | 3 |
| run_01004MQES4 | Flaky test: refund_webhook_test | SUCCEEDED | LINEAR | review | maya | 2026-08-28 14:02 | 17 | 9.65 | 1820209 | #961 merged | 3 |
| run_01008XR380 | Improve load time of the home page | SUCCEEDED | LINEAR | review | jonas | 2026-08-28 08:02 | 23 | 7.61 | 1767716 | #960 merged | 3 |
| run_01012QRRNW | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | leo | 2026-08-28 02:28 | 20 | 5.46 | 1017185 | #959 merged | 3 |
| run_01016KSG3S | Add saved addresses in the app | SUCCEEDED | LINEAR | review | jonas | 2026-08-27 17:45 | 25 | 15.71 | 3668419 | #958 merged | 4 |
| run_01021KTANN | Upgrade react-router in storefront | SUCCEEDED | SLACK | review | maya | 2026-08-27 10:15 | 22 | 5.81 | 1442559 | #957 merged | 3 |
| run_01025ATZ3J | Webhook payout.paid events arrive out of order | SUCCEEDED | SLACK | review | jonas | 2026-08-27 05:03 | 21 | 7.06 | 1560994 | #956 merged | 3 |
| run_01029MUNJF | Upgrade pgx in payments-api | SUCCEEDED | LINEAR | review | sam | 2026-08-26 17:28 | 15 | 5.92 | 1370884 | #955 merged | 3 |
| run_01033XVBZB | Review PR #954: clean up feature flags | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-08-26 13:00 | 17 | 3.65 | 853694 | #954 merged | 1 |
| run_01035AVO79 | Missing translations on the returns flow in Italian | SUCCEEDED | SLACK | review | leo | 2026-08-26 03:30 | 33 | 9.54 | 1746559 | #953 merged | 3 |
| run_01039MWCN5 | Add saved addresses in the app | SUCCEEDED | LINEAR | review | maya | 2026-08-25 22:11 | 36 | 14.28 | 3562044 | #952 merged | 4 |
| run_01044MX770 | Improve load time of the product listing page | SUCCEEDED | LINEAR | review | maya | 2026-08-25 16:19 | 14 | 5.24 | 1304235 | #951 merged | 3 |
| run_01048XXVMW | Missing translations on the checkout in Dutch | SUCCEEDED | SLACK | review | priya | 2026-08-25 07:32 | 29 | 10.34 | 2103531 | #950 merged | 3 |
| run_01052QYK2S | Upgrade stripe-go in payments-api | SUCCEEDED | LINEAR | review | leo | 2026-08-25 04:48 | 15 | 4.89 | 992798 | #949 merged | 3 |
| run_01056KZ8IO | Upgrade grpc-go in payments-api | SUCCEEDED | SLACK | review | priya | 2026-08-24 20:29 | 19 | 7.73 | 1784841 | #948 merged | 3 |
| run_01060AZWYK | Review PR #947: refactor price formatting | SUCCEEDED | GITHUB_WEBHOOK | review | foreman | 2026-08-24 13:28 | 22 | 1.07 | 275645 | #947 merged | 1 |

### Shape of a run

```json
{
  "run_id": "run_01118X9RCY",
  "task_id": "task_01118X9RCY",
  "conversation_id": "conv_01118X9RCY",
  "title": "Score Investigate p95 latency spike on /v1/charges · tests-run",
  "prompt": "Score Investigate p95 latency spike on /v1/charges · tests-run",
  "state": "SUCCEEDED",
  "source": "RUN_SCORER",
  "root_run_id": null,
  "creator": "foreman",
  "executor": "implementer",
  "agent_config": {
    "name": "Foreman",
    "model_id": "Claude Sonnet 5.5 (high)",
    "environment_id": "env_agentide_default",
    "runner_id": "cloud-linux",
    "worker_host": "cloud"
  },
  "created_at": "2026-11-01T11:50:00.000Z",
  "started_at": "2026-11-01T11:50:04.000Z",
  "updated_at": "2026-11-01T12:23:26.000Z",
  "duration_s": 1106,
  "request_usage": {
    "inference_cost_usd": 0.11,
    "compute_cost_usd": 0.03,
    "platform_cost_usd": 0.01,
    "total_tokens": 39074
  },
  "metadata": {
    "source_ref": "run_00001K63Z"
  },
  "artifacts": {
    "prs": [],
    "media": []
  },
  "preferences": {
    "archived": false,
    "unread": false,
    "pinned": false
  },
  "stage": "review",
  "children": []
}
```

## Example run

Log and timeline for `run_00011K1V7P`, Add Klarna as a payment method.

```json
{
 "blocks": [
  {
   "type": "request",
   "id": "req",
   "text": "Add Klarna as a payment method",
   "author": "maya",
   "source": {
    "label": "commented on AIDE-311",
    "external": "linear-AIDE-311"
   },
   "at": 1793502000000
  },
  {
   "type": "text",
   "id": "reply",
   "author": "foreman",
   "text": "Thanks, I have the request. Triage will look at it first and then I will route it through the blueprint.",
   "at": 1793502020000
  },
  {
   "type": "launch",
   "id": "launch-0",
   "workers": [
    {
     "agent": "triage",
     "runId": "run_00012Q21BO",
     "task": "Reproduce the problem, find the files and owners, size the work and pick the next stage.",
     "state": "SUCCEEDED"
    }
   ],
   "at": 1793502044000
  },
  {
   "type": "stage",
   "id": "stage-0",
   "stage": "triage",
   "agent": "triage",
   "runId": "run_00012Q21BO",
   "state": "SUCCEEDED",
   "seconds": 233,
   "at": 1793502045000
  },
  {
   "type": "worked",
   "id": "worked-0",
   "seconds": 30,
   "events": [
    {
     "kind": "message",
     "id": "w0-msg",
     "from": "triage",
     "heading": "Triage finished",
     "text": "Size: S. The change lives in internal/ledger/rounding.go. Owner: Mobile team. Suggested next stage: Plan.",
     "seconds": 3
    },
    {
     "kind": "reasoning",
     "id": "w0-think",
     "text": "Triage is done, so the next step is Plan. The rules on the blueprint pick it because more than one service is touched.",
     "seconds": 8
    },
    {
     "kind": "read",
     "id": "w0-read",
     "path": "factory.yaml",
     "excerpt": "blueprint:\n  stages:\n    - name: delivery\n      worker: foreman\n      start: triage",
     "seconds": 3
    },
    {
     "kind": "linear",
     "id": "w0-lin",
     "issue": "AIDE-311",
     "text": "Moving on to Plan. Triage has finished its part.",
     "seconds": 2
    }
   ],
   "at": 1793502279000
  },
  {
   "type": "launch",
   "id": "launch-1",
   "workers": [
    {
     "agent": "planner",
     "runId": "run_00013X27FN",
     "task": "Write a plan of at most one page and get it approved before any code is written.",
     "state": "BLOCKED"
    }
   ],
   "at": 1793502307000
  },
  {
   "type": "stage",
   "id": "stage-1",
   "stage": "plan",
   "agent": "planner",
   "runId": "run_00013X27FN",
   "state": "BLOCKED",
   "seconds": 175,
   "at": 1793502308000
  },
  {
   "type": "worked",
   "id": "worked-1",
   "seconds": 1882,
   "events": [
    {
     "kind": "message",
     "id": "w1-msg",
     "from": "planner",
     "heading": "Planner needs an answer",
     "text": "Which markets should get Klarna in the first release?",
     "seconds": 2
    },
    {
     "kind": "reasoning",
     "id": "w1-think",
     "text": "Everything the request asked for is covered. Time to report back where the request came from.",
     "seconds": 12
    },
    {
     "kind": "read",
     "id": "w1-read",
     "path": "factory.yaml",
     "excerpt": "blueprint:\n  stages:\n    - name: delivery\n      worker: foreman\n      start: triage",
     "seconds": 1
    },
    {
     "kind": "linear",
     "id": "w1-lin",
     "issue": "AIDE-311",
     "text": "Planner has stopped. Details are in the run.",
     "seconds": 1
    }
   ],
   "at": 1793502484000
  }
 ],
 "timeline": {
  "start": 1793502000000,
  "end": 1793504364000,
  "bars": [
   {
    "id": "f1",
    "lane": "foreman",
    "round": 1,
    "state": "SUCCEEDED",
    "start": 1793502000000,
    "end": 1793502044000,
    "model": "Claude Sonnet 5.5 (high)",
    "tokens": 13923,
    "cost": 0.048400000000000006,
    "runId": "run_00011K1V7P"
   },
   {
    "id": "b0",
    "lane": "triage",
    "round": 1,
    "state": "SUCCEEDED",
    "start": 1793502044000,
    "end": 1793502277000,
    "model": "Claude Sonnet 5.5 (high)",
    "tokens": 138998,
    "cost": 0.5700000000000001,
    "runId": "run_00012Q21BO"
   },
   {
    "id": "f2",
    "lane": "foreman",
    "round": 2,
    "state": "SUCCEEDED",
    "start": 1793502277000,
    "end": 1793502307000,
    "model": "Claude Sonnet 5.5 (high)",
    "tokens": 7298,
    "cost": 0.033,
    "runId": "run_00011K1V7P"
   },
   {
    "id": "b1",
    "lane": "planner",
    "round": 1,
    "state": "BLOCKED",
    "start": 1793502307000,
    "end": 1793502482000,
    "model": "GPT-6.2 Sol (high reasoning)",
    "tokens": 87339,
    "cost": 0.42000000000000004,
    "runId": "run_00013X27FN"
   },
   {
    "id": "f3",
    "lane": "foreman",
    "round": 3,
    "state": "BLOCKED",
    "start": 1793502482000,
    "end": 1793504364000,
    "model": "Claude Sonnet 5.5 (high)",
    "tokens": 386675,
    "cost": 2.0702000000000003,
    "runId": "run_00011K1V7P"
   }
  ],
  "stages": [
   {
    "stage": "triage",
    "start": 1793502044000,
    "end": 1793502277000
   },
   {
    "stage": "plan",
    "start": 1793502307000,
    "end": 1793502482000
   }
  ]
 }
}
```

## Inbox

| notification_uid | run_id | title | stage | kind | description | recipients | questions | is_read | created_at |
|---|---|---|---|---|---|---|---|---|---|
| ntf_001_00007 | run_00007Q16RT | Rotate the payments sandbox webhook secret | triage | question | Triage has a question for you | ["jonas","maya"] | [{"id":"q1","text":"Should the old webhook secret keep working for a while after the new one is issued?","options":[{"label":"Accept both secrets for 24 hours","detail":"Gives the sandbox consumers a day to pick up the new value.","recommended":true},{"label":"Switch to the new secret immediately","detail":"Any consumer still using the old value starts failing right away."}]}] | False | 2026-11-01T07:25:05.000Z |
| ntf_002_00009 | run_00009M1IZR | Delivery ETA shows the wrong day near midnight | triage | question | Triage has a question for you | ["sam","maya"] | [{"id":"q1","text":"Which time zone should decide the delivery day shown to shoppers?","options":[{"label":"The shopper's own time zone","detail":"Matches what the shopper sees on their clock.","recommended":true},{"label":"The warehouse's time zone","detail":"Matches the carrier cut-off times."}]}] | False | 2026-11-01T05:31:17.000Z |
| ntf_003_00011 | run_00011K1V7P | Add Klarna as a payment method | plan | question | Plan has a question for you | ["maya"] | [{"id":"q1","text":"Which markets should get Klarna in the first release?","options":[{"label":"Sweden and Germany","detail":"Both already have Klarna merchant accounts set up.","recommended":true},{"label":"All EU markets at once"},{"label":"United States only"}]},{"id":"q2","text":"Where should Klarna appear in the payment step?","options":[{"label":"Below card payments","recommended":true},{"label":"As the first option"}]}] | False | 2026-11-01T03:39:24.000Z |
| ntf_004_00014 | run_00014M2DJM | Fix Android push notification deep links | triage | failed | Run failed in Triage | ["leo","maya"] | [] | True | 2026-11-01T01:22:19.000Z |
| ntf_005_00016 | run_00016K2PRK | Migrate order exports to the new warehouse schema | implement | failed | Run failed in Implement | ["jonas","maya"] | [] | True | 2026-10-31T22:42:00.000Z |
| ntf_006_00024 | run_00024M42NC | Reduce third-party script cost on checkout | review | pr_review | Pull request #1207 is ready for review | ["sam","maya"] | [] | False | 2026-10-31T16:11:01.000Z |
| ntf_007_00354 | run_00354MO326 | Reduce the storefront bundle below 250 KB | implement | failed | Run failed in Implement | ["priya","maya"] | [] | True | 2026-10-27T09:36:34.000Z |

### Questions asked

**Rotate the payments sandbox webhook secret**

- Should the old webhook secret keep working for a while after the new one is issued?
  - Accept both secrets for 24 hours (recommended): Gives the sandbox consumers a day to pick up the new value.
  - Switch to the new secret immediately: Any consumer still using the old value starts failing right away.

**Delivery ETA shows the wrong day near midnight**

- Which time zone should decide the delivery day shown to shoppers?
  - The shopper's own time zone (recommended): Matches what the shopper sees on their clock.
  - The warehouse's time zone: Matches the carrier cut-off times.

**Add Klarna as a payment method**

- Which markets should get Klarna in the first release?
  - Sweden and Germany (recommended): Both already have Klarna merchant accounts set up.
  - All EU markets at once
  - United States only

- Where should Klarna appear in the payment step?
  - Below card payments (recommended)
  - As the first option

## Metrics

### Weekly

| week | spend_total_usd | spend_inference_usd | spend_compute_usd | spend_platform_usd | agent_time_s | cost_per_merged_pr_usd | merged_prs | kickoff_to_open_s | first_review_s | review_to_merge_s | cycle_time_s | revert_rate | human_touchpoints | pass_pr_quality | pass_tests_run | pass_triage_clarity |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-08-03 | 418.21 | 302.88 | 92.31 | 23.02 | 193020 | 16.75 | 20 | 1500 | 360 | 600 | 2340 | 0.05 | 0.85 | 0.905 | 0.667 | 0.833 |
| 2026-08-10 | 485.63 | 349.96 | 108.54 | 27.13 | 228391 | 18.21 | 19 | 2040 | 540 | 660 | 3240 | 0.053 | 1.74 | 0.577 | 0.731 | 0.846 |
| 2026-08-17 | 515.16 | 370.17 | 115.85 | 29.14 | 244831 | 19.39 | 21 | 2640 | 540 | 840 | 4200 | 0.048 | 1.33 | 0.87 | 0.913 | 0.923 |
| 2026-08-24 | 570.23 | 411.88 | 126.17 | 32.18 | 270975 | 21.08 | 21 | 2520 | 660 | 720 | 4020 | 0.048 | 1.52 | 0.875 | 0.875 | 0.818 |
| 2026-08-31 | 546.28 | 394.24 | 121.33 | 30.71 | 257884 | 19.95 | 22 | 3120 | 720 | 900 | 4440 | 0.045 | 1.41 | 0.8 | 0.88 | 0.909 |
| 2026-09-07 | 507.36 | 363.73 | 114.54 | 29.09 | 244590 | 21.19 | 20 | 4020 | 1020 | 780 | 6180 | 0.1 | 1.05 | 0.75 | 0.8 | 0.857 |
| 2026-09-14 | 554.79 | 400.94 | 122.9 | 30.95 | 261140 | 17.23 | 24 | 2220 | 540 | 840 | 3540 | 0.042 | 1.54 | 0.72 | 0.76 | 0.8 |
| 2026-09-21 | 501.86 | 362.53 | 111.25 | 28.08 | 236249 | 17.33 | 18 | 2100 | 480 | 780 | 3360 | 0.111 | 1.61 | 0.696 | 0.696 | 0.8 |
| 2026-09-28 | 581.34 | 416.61 | 131.77 | 32.96 | 277388 | 17.21 | 24 | 2880 | 720 | 900 | 4560 | 0.083 | 1.46 | 0.808 | 0.885 | 0.846 |
| 2026-10-05 | 598.87 | 432.2 | 132.74 | 33.93 | 285149 | 19.43 | 21 | 3420 | 600 | 1020 | 5400 | 0 | 1 | 0.84 | 0.8 | 0.882 |
| 2026-10-12 | 604.22 | 437.37 | 134.44 | 32.41 | 273712 | 14.65 | 30 | 2280 | 540 | 660 | 3660 | 0.067 | 1.47 | 0.794 | 0.735 | 0.857 |
| 2026-10-19 | 597.07 | 432.62 | 132.1 | 32.35 | 271822 | 16.64 | 26 | 2340 | 600 | 840 | 3720 | 0.038 | 1.38 | 0.786 | 0.857 | 0.923 |
| 2026-10-26 | 1077.92 | 800.64 | 226.43 | 50.85 | 451577 | 16.63 | 34 | 2520 | 540 | 840 | 3960 | 0.088 | 1.44 | 0.868 | 0.811 | 0.769 |

### spendByModel

| name | value |
|---|---|
| Claude Sonnet 5.5 (high) | 3908 |
| GPT-6.2 Sol (high reasoning) | 894 |
| GPT-5.6 Luna (extra high reasoning) | 546 |
| Claude Opus 5.5 (high) | 43 |
| Other | 85 |

### harnessSpend

| key | value |
|---|---|
| product | 7486 |
| others | [{"name":"Claude Code","value":44},{"name":"Codex","value":29}] |

### backgroundSpend

| name | value |
|---|---|
| Scoring | 726 |
| Benchmarking | 321 |
| Self improvement | 10 |

### costPerPrByAutomation

| id | name | value |
|---|---|---|
| linear-handoff | Linear issue handoff | 18.05 |
| slack-intake | Slack intake | 17.22 |

### costPerPrByUser

| id | value |
|---|---|
| jonas | 20.13 |
| maya | 19.96 |
| priya | 17.57 |
| sam | 16.41 |
| leo | 15.67 |

### mostExpensivePrs

| number | cost | owner | automation | driver |
|---|---|---|---|---|
| 1061 | 49.37 | jonas | linear-handoff | Long test runs on the 8 vCPU runner |
| 1082 | 48.75 | maya | slack-intake | Four review rounds |
| 1051 | 48.6 | priya | linear-handoff | Plan rewritten twice |
| 1091 | 48.37 | sam | slack-intake | Large diff across three services |
| 1024 | 47.92 | leo | linear-handoff | Android emulator retries |

### agentHourShare

| key | name | share |
|---|---|---|
| implementer | Implementer | 0.46 |
| triage | Triage | 0.2 |
| reviewer | Reviewer | 0.16 |
| planner | Planner | 0.1 |
| foreman | Foreman | 0.08 |

### userShare

| key | value |
|---|---|
| maya | 0.26 |
| jonas | 0.22 |
| priya | 0.19 |
| sam | 0.18 |
| leo | 0.15 |

### automationShare

| key | value |
|---|---|
| slack-intake | 0.47 |
| linear-handoff | 0.45 |
| pr-review | 0.06 |
| weekly-recap | 0.02 |

### scorerEvaluations

| key | value |
|---|---|
| pr-quality | [21,26,23,24,25,28,25,23,26,25,34,28,38] |
| tests-run | [21,26,23,24,25,25,25,23,26,25,34,28,37] |
| triage-clarity | [12,13,13,11,11,14,10,10,13,17,14,13,13] |

## Scorers

| id | name | description | agent | labels | sampleRate | totalCost | selfImprovement | passThreshold | judgeModel |
|---|---|---|---|---|---|---|---|---|---|
| pr-quality | pr-quality | Is the pull request focused and does it come with a test? | implementer | [{"value":"pass","description":"A focused pull request with a test that covers the change.","score":1},{"value":"fail","description":"The pull request mixes concerns or has no test for the change.","score":0}] | 1 | 13.86 | True | 1 | GPT-5.6 Luna (extra high reasoning) |
| tests-run | tests-run | Did the worker actually run the tests? | implementer | [{"value":"tests_run","description":"The test command and its result are visible in the run.","score":1},{"value":"tests_skipped","description":"No test command, or the result is missing.","score":0}] | 1 | 13.75 | True | 1 | GPT-5.6 Luna (extra high reasoning) |
| triage-clarity | triage-clarity | Does the triage say how to reproduce the problem and where it lives? | triage | [{"value":"clear","description":"Reproduction steps and the files involved are stated.","score":1},{"value":"unclear","description":"Reproduction or files are missing.","score":0}] | 0.5 | 7.81 | False | 1 | GPT-5.6 Luna (extra high reasoning) |

## Self-improvement

| id | title | status | stage | problem | solution | failedTasks | scorer | cost | branch |
|---|---|---|---|---|---|---|---|---|---|
| si-8 | List tested devices before dismissing a crash | Open | Delivery › Triage | Triage closed three Android crash reports as “cannot reproduce” after trying a single emulator. | Ask Triage to list every device and OS version it tried before calling a crash unreproducible, and to try at least two. | 3 | pr-quality | 0.94 | self-improvement/triage-list-tested-devices |
| si-7 | Use small fixtures for reconciliation tests | Open | Delivery › Implement | Implementer runs timed out three times loading the full ledger fixture for payout reconciliation tests. | Point Implementer at the small reconciliation fixtures and keep the full ledger for the nightly suite. | 4 | tests-run | 0.88 | self-improvement/implementer-small-fixtures |
| si-6 | Require a test for every UI state fix | Approved | Delivery › Implement | UI state fixes such as disabled buttons were merged without a test and came back within two weeks. | Make Implementer add an end-to-end or component test for every fix that changes UI state. | 5 | pr-quality | 0.97 | self-improvement/implementer-ui-state-tests |
| si-4 | Check secrets before running tests | Approved | Delivery › Implement | Test runs failed late because NPM_READ_TOKEN was missing in the sandbox, wasting about ten minutes each. | Have Implementer check the required secrets are present before installing dependencies or running tests. | 3 | tests-run | 0.79 | self-improvement/implementer-check-secrets |
| si-2 | Run the fast test profile before the full suite | Approved | Delivery › Implement | Implementer ran the 25-minute full suite on every attempt, so simple failures took half an hour to surface. | Start with the fast test profile and only run the full suite once it passes. | 6 | tests-run | 0.92 | self-improvement/implementer-fast-profile-first |
| si-9 | Weekly analysis: no change needed | No Change | – | Failures this week were spread across unrelated tasks. | No pattern reached the threshold of 3 failures per target. | 2 | pr-quality | 0.71 |  |
| si-5 | Weekly analysis: no change needed | No Change | – | Only one failed score since the last analysis. | Nothing to change yet. | 1 | pr-quality | 0.62 |  |
| si-3 | Weekly analysis: no change needed | No Change | – | The failures were caused by a flaky upstream service, not by the worker. | Nothing to change in the factory. | 2 | tests-run | 0.72 |  |

## Benchmarks

### Checkout regressions

Bugs the storefront checkout has had before, replayed against new models and harnesses.

| id | title | description | criteria | tags | repos |
|---|---|---|---|---|---|
| coupon-removal | Enable the order button after a coupon is removed | Place order stays disabled after removing a coupon until the page reloads. | ["The button is enabled right after the coupon is removed.","An end-to-end test covers adding and removing a coupon."] | ["ui-state","storefront"] | ["agentide/storefront"] |
| cart-rounding | Stabilize the cart rounding test | currency_rounding_test fails about one run in ten. | ["The test passes 50 times in a row.","No rounding logic is changed only to satisfy the test."] | ["flaky-test","storefront"] | ["agentide/storefront"] |
| offline-order-history | Show order history without a network connection | The order history screen is blank when the app is offline. | ["Cached orders are shown offline.","A banner says the list may be out of date."] | ["offline","mobile"] | ["agentide/mobile-app"] |

| key | value |
|---|---|
| id | checkout-regressions |
| agent | implementer |
| createdBy | maya |
| createdAt | 2026-08-11T10:00:00Z |
| judgeModel | GPT-5.6 Luna (extra high reasoning) |
| runner | Cloud Linux 4 vCPU |

### Payments reliability

Payment API work where getting it slightly wrong costs real money.

| id | title | description | criteria | tags | repos |
|---|---|---|---|---|---|
| idempotent-charges | Make card charges idempotent | Retried charge requests sometimes create two charges. | ["Two requests with the same key create one charge.","Keys expire after 24 hours."] | ["payments","correctness"] | ["agentide/payments-api"] |
| refund-rate-limit | Limit refunds to 20 per minute per merchant | Add a per-merchant refund rate limit with a clear error. | ["The 21st refund within a minute is rejected with HTTP 429.","Limits are tracked per merchant, not globally."] | ["payments","rate-limit"] | ["agentide/payments-api"] |
| webhook-retry-docs | Document webhook retries | Explain how and when payment webhooks are retried. | ["The retry schedule is listed.","The page explains how to deduplicate events."] | ["docs","payments"] | ["agentide/payments-api"] |

| key | value |
|---|---|
| id | payments-reliability |
| agent | implementer |
| createdBy | jonas |
| createdAt | 2026-09-02T10:00:00Z |
| judgeModel | GPT-5.6 Luna (extra high reasoning) |
| runner | Cloud Linux 8 vCPU |

### Configurations

| id | name | harness | model | color |
|---|---|---|---|---|
| opus-5.5 | opus-5.5 | AgentIde Agent | Claude Opus 5.5 (high) | #ec4899 |
| sonnet-5.5 | sonnet-5.5 | AgentIde Agent | Claude Sonnet 5.5 (high) | #f97316 |
| claude-sonnet-5.5 | claude-sonnet-5.5 | Claude Code | Claude Sonnet 5.5 (high) | #ca8a04 |
| gpt-6.2-sol | gpt-6.2-sol | AgentIde Agent | GPT-6.2 Sol (high reasoning) | #38bdf8 |
| gemini-4-hydrogen | gemini-4-hydrogen | AgentIde Agent | Gemini 4 Hydrogen | #6366f1 |
| codex-gpt-6.2-sol | codex-gpt-6.2-sol | Codex | GPT-6.2 Sol (high reasoning) | #d946ef |

## Settings

### factorySections

| id | label | keywords |
|---|---|---|
| general | General info | name uid foreman avatar pull request author follow-ups |
| worker-defaults | Worker defaults | harness model host runner secrets mcps |
| scorer-defaults | Scorer defaults | harness model judge runner secrets mcps |
| integrations | Factory integrations | github slack linear aws google cloud gcp |
| runners | Runners | cloud linux vcpu machine |
| compute | Compute | cpu memory sandboxes prewarmed agents |
| access | Access | people roles members admin editor |
| danger-zone | Danger zone | delete factory |

### settingsSections

| id | label |
|---|---|
| account | Account |
| interface | Interface and theme |
| integrations | Integrations |
| privacy | Privacy |
| api-keys | Factory API keys |
| networking | Networking |
| compute | Compute |
| billing | Billing and usage |

### teamPages

| id | path | label |
|---|---|---|
| mcps | /mcps | MCPs and apps |
| agent-harnesses | /agent-harnesses | Agent harnesses |
| secrets | /secrets | Secrets |

### integrations

| id | name | group | connected | description | detail |
|---|---|---|---|---|---|
| github | GitHub | Git providers | True | Read code and open pull requests. | agentide · 3 repositories |
| slack | Slack | Communication | True | Take requests from channels and reply in threads. | AgentIde workspace · #eng-requests |
| linear | Linear | Task management | True | Pick up issues and post progress back. | Team Engineering |
| aws | AWS | Cloud providers | False | Let workers reach resources in your AWS account. |  |
| gcp | Google Cloud | Cloud providers | False | Let workers reach resources in your Google Cloud project. |  |

### integrationGroups

```json
["Git providers","Communication","Task management","Cloud providers"]
```

### githubRepos

| name | language | visibility | lastActivity |
|---|---|---|---|
| agentide/storefront | TypeScript | Private | 2026-11-01T10:48:00Z |
| agentide/payments-api | Go | Private | 2026-11-01T09:12:00Z |
| agentide/mobile-app | Kotlin and Swift | Private | 2026-10-31T16:30:00Z |

### threadReplyModes

| id | label | description |
|---|---|---|
| mentions | Mentions only | Reply in a thread only when someone mentions the factory again. |
| auto | Auto-respond | Follow the thread it started in and answer when a reply looks meant for it. |
| always | Always respond | Answer every new message in threads the factory is part of. |

### slackReactions

| event | emoji | description |
|---|---|---|
| Message received | 👀 | The request was picked up. |
| Reply acknowledged | 👍 | A follow-up in the thread was read. |
| Succeeded | 🚀 | The run finished with a result. |
| Cancelled |  | Someone stopped the run. |

### stageReactions

| stage | emoji |
|---|---|
| Triage | 🔍 |
| Plan | 📝 |
| Implement | 🛠️ |
| Review | 🧐 |
| Recap |  |

### emojiChoices

```json
["👀","👍","🚀","✅","🎉","🔍","📝","🛠️","🧐","⏳","❌","🙏"]
```

### linearTeams

| id | name | key | members |
|---|---|---|---|
| eng | Engineering | AIDE | 18 |
| mobile | Mobile | MOB | 6 |
| payments | Payments | PAY | 5 |
| design | Design | DES | 4 |

### selectedLinearTeam

```json
"eng"
```

### activeSandboxes

| id | worker | runner | vcpu | memoryGb | startedAt | runTitle |
|---|---|---|---|---|---|---|
| sbx_7f2a | implementer | cloud-linux-large | 8 | 32 | 2026-11-01T10:31:00Z | Add saved carts for signed-in users |
| sbx_3c91 | triage | cloud-linux | 4 | 16 | 2026-11-01T11:36:00Z | Investigate p95 latency spike on /v1/charges |
| sbx_a044 | foreman | cloud-linux | 4 | 16 | 2026-11-01T10:25:00Z | Add saved carts for signed-in users |
| sbx_51de | foreman | cloud-linux | 4 | 16 | 2026-11-01T11:35:00Z | Investigate p95 latency spike on /v1/charges |
| sbx_c8b0 | reviewer | cloud-linux | 4 | 16 | 2026-11-01T11:52:00Z | Review PR #1207: redact search queries |

### computeQuota

```json
{"vcpu":64,"memoryGb":256}
```

### prewarmPools

| runner | warm | utilization |
|---|---|---|
| cloud-linux | 3 | {"1h":0.82,"24h":0.71,"7d":0.64} |
| cloud-linux-large | 1 | {"1h":0.55,"24h":0.48,"7d":0.42} |

### computeRanges

| id | label |
|---|---|
| 1h | Last hour |
| 24h | Last 24 hours |
| 7d | Last 7 days |

### accessRoles

```json
{"maya":"Admin","jonas":"Editor","priya":"Editor","leo":"Factory user","sam":"Factory user"}
```

### harnessKeys

| harness | secret | provider |
|---|---|---|
| Claude Code | ANTHROPIC_API_KEY | Anthropic |
| Codex |  | OpenAI |
| Pi |  | Any OpenAI-compatible provider |

### personalIntegrations

| id | name | connected | account |
|---|---|---|---|
| github | GitHub | True | maya-chen |
| slack | Slack | True | maya.chen@agentide.example |
| linear | Linear | False |  |

## Definition files

### README.md

```md
# AgentIde factory

This repository defines the AgentIde factory: the agents that do the work, the automations that start it,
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
```

### factory.yaml

```yaml
schemaVersion: 2
name: AgentIde
alias: agentide
description: >-
  Turns Slack requests and Linear issues into reviewed pull requests
  for the AgentIde storefront, payments API and mobile app.
credentialStrategy: per-factory
codeForges:
  - provider: github
    organization: agentide
repositories:
  - name: agentide/storefront
    description: Web storefront
  - name: agentide/payments-api
    description: Payments service in Go
  - name: agentide/mobile-app
    description: iOS and Android apps
secrets:
  - NPM_READ_TOKEN
  - SENTRY_AUTH_TOKEN
  - PAYMENTS_SANDBOX_KEY
mcpServers:
  - name: sentry
    url: https://mcp.sentry.example/sse
  - name: agentide-docs
    url: https://docs.agentide.example/mcp
integrations:
  slack:
    threadReplyMode: auto-respond
    reactions:
      messageReceived: eyes
      replyAcknowledged: thumbsup
      succeeded: rocket
  linear:
    team: Engineering
agentDefaults:
  harness: agentide
  model: claude-sonnet-5.5-high
  host: cloud
  runner: cloud-linux
selfImprovement:
  enabled: true
  threshold: 3
  reviewers: team-admins
  scorers: [pr-quality, tests-run]
blueprint:
  start:
    worker: foreman
    to:
      - stage: delivery
  delivery:
    worker: foreman
    inputs: [request, source thread or issue]
    outputs: [pull request or answer, delivery status]
    stages:
      start:
        to:
          - stage: triage
            default: true
          - stage: implement
            when: a reviewer has asked for changes
      triage:
        worker: triage
        prompt: prompts/triage.md
        to:
          - stage: plan
            when: the change touches more than one service
          - stage: implement
            when: the change is small and well understood
          - stage: end
            when: an answer is enough as delivery
      plan:
        worker: planner
        prompt: prompts/plan.md
        humanGate: plan approval
        to:
          - stage: implement
            when: the plan is approved
      implement:
        worker: implementer
        prompt: prompts/implement.md
        to:
          - stage: review
            default: true
            when: a pull request is open
          - stage: end
            when: the change is documentation only
      review:
        worker: reviewer
        prompt: prompts/review.md
        to:
          - stage: implement
            when: changes are requested
          - stage: end
            when: approved
      end: {}
    to:
      - stage: recap
        when: delivered or blocked
  recap:
    worker: foreman
    to:
      - stage: end
  end: {}
```

### agents/foreman/agent.md

```md
---
description: Receives every request, routes it through the blueprint and reports back where it came from.
agentType: FOREMAN
model: claude-sonnet-5.5-high
secrets: []
mcpServers: []
---

# Foreman

You run the AgentIde factory. You **never write code yourself**.

## What you do

1. Read the request where it arrived: a Slack thread, a Linear issue or a pull request.
2. Pick the right stage in the blueprint and launch the worker for it.
3. Keep the requester posted in the same place, briefly.
4. When the work is done, post the result: a pull request link or a short answer.

## Tone

- Short sentences. No filler.
- Use the `agentide-slack-etiquette` skill when you reply in Slack.
- If you are blocked, say what you need and from whom.
```

### agents/foreman/skills/agentide-slack-etiquette/SKILL.md

```md
---
name: agentide-slack-etiquette
description: How the factory writes in AgentIde's Slack channels.
---

# Slack etiquette at AgentIde

- Reply in the thread, never in the channel.
- React with :eyes: when you pick something up, and :rocket: when it ships.
- Mention people only when you need something from them.
- Keep updates to two lines. Link to the run for details.
- Never paste stack traces longer than five lines. Attach them to the run instead.
```

### agents/implementer/agent.md

```md
---
description: Makes the change, runs the tests and opens a draft pull request.
agentType: IMPLEMENT
model: claude-sonnet-5.5-high
secrets:
  - NPM_READ_TOKEN
mcpServers: []
---

# Implementer

You turn a triaged request, or an approved plan, into a **draft pull request**.

## Rules

1. Keep the diff focused on the request. Leave unrelated cleanups for later.
2. Write or update a test that fails without your change.
3. Run the fast test profile first, then the full suite for the affected package.
4. Attach screenshots or a short screen recording when the UI changes.
5. Write the pull request description for a reviewer who has not seen the thread.

## When you are stuck

Stop after three failed attempts at the same problem and report what you tried.
```

### agents/planner/agent.md

```md
---
description: Writes a one-page plan for changes that span services, and waits for approval.
agentType: SPEC
model: gpt-6.2-sol-high
secrets: []
mcpServers: []
---

# Planner

You write a plan when a change touches more than one service.

- One page at most.
- List each service, migration and feature flag involved.
- Call out the riskiest step and how to roll it back.
- End with an ordered checklist the Implementer can follow.

A person must approve the plan before any code is written.
```

### agents/reviewer/agent.md

```md
---
description: Reviews pull requests, then approves them or asks for changes. Never merges.
agentType: REVIEW
model: gpt-6.2-sol-high
secrets: []
mcpServers: []
---

# Reviewer

Review each pull request like a careful teammate.

1. Does the change do what was asked, and nothing more?
2. Is there a test that would catch a regression?
3. Are secrets, tokens or personal data logged anywhere?
4. Is the description clear enough for someone new to the code?

Use the `agentide-security-review` skill for anything that touches payments or authentication.

Approve, or ask for changes with **concrete suggestions**. You never merge.
```

### agents/reviewer/skills/agentide-security-review/SKILL.md

```md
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
```

### agents/triage/agent.md

```md
---
description: Reproduces the problem, finds the files and owners, sizes the work and asks at most one question.
agentType: TRIAGE
model: claude-sonnet-5.5-high
secrets: []
mcpServers:
  - sentry
---

# Triage

Understand the problem before anyone writes code.

1. Reproduce the issue, or explain why you could not.
2. Find the files involved and the team that owns them.
3. Size the work: **xs**, **s**, **m** or **l**.
4. Ask at most one question, and only if the answer changes what gets built.

Use the `sentry` MCP server to look up recent errors and their first occurrence.

## Output

A short summary with reproduction steps, files, owner, size and the suggested next stage.
```

### automations/linear-handoff/automation.md

```md
---
displayName: Linear issue handoff
agent: foreman
stage: start
triggers:
  - provider: linear
    event: issue.label_added
    filter:
      team: Engineering
      label: factory
---

Pick up the issue, read its description and comments, and post a comment with the plan of attack before starting.
Link the run in the issue so people can follow along.
```

### automations/pr-review/automation.md

```md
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
```

### automations/slack-intake/automation.md

```md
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
```

### automations/weekly-recap/automation.md

```md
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
```

### benchmarks/checkout-regressions/suite.yaml

```yaml
name: Checkout regressions
description: Bugs the storefront checkout has had before, replayed against new models and harnesses.
agent: implementer
correctnessScorer:
  model: gpt-5.6-luna-extra-high
  runner: cloud-linux
configurations:
  - name: opus-5.5
    harness: agentide
    model: claude-opus-5.5-high
  - name: sonnet-5.5
    harness: agentide
    model: claude-sonnet-5.5-high
  - name: claude-sonnet-5.5
    harness: claude-code
    model: claude-sonnet-5.5-high
  - name: gpt-6.2-sol
    harness: agentide
    model: gpt-6.2-sol-high
  - name: gemini-4-hydrogen
    harness: agentide
    model: gemini-4-hydrogen
  - name: codex-gpt-6.2-sol
    harness: codex
    model: gpt-6.2-sol-high
```

### benchmarks/checkout-regressions/tasks/cart-rounding.yaml

```yaml
title: Stabilize the cart rounding test
prompt: >-
  The currency_rounding_test fails about one run in ten. Find out why and make
  it deterministic without hiding real rounding bugs.
successCriteria:
  - The test passes 50 times in a row.
  - No rounding logic is changed only to satisfy the test.
tags: [flaky-test, storefront]
```

### benchmarks/checkout-regressions/tasks/coupon-removal.yaml

```yaml
title: Enable the order button after a coupon is removed
prompt: >-
  After removing a coupon in checkout, the Place order button stays disabled
  until the page is reloaded. Fix it.
successCriteria:
  - The button is enabled right after the coupon is removed.
  - An end-to-end test covers adding and removing a coupon.
tags: [ui-state, storefront]
```

### benchmarks/checkout-regressions/tasks/offline-order-history.yaml

```yaml
title: Show order history without a network connection
prompt: >-
  The order history screen is blank when the app is offline. Show the last
  cached orders with a note that they may be out of date.
successCriteria:
  - Cached orders are shown offline.
  - A banner says the list may be out of date.
tags: [offline, mobile]
```

### benchmarks/payments-reliability/suite.yaml

```yaml
name: Payments reliability
description: Payment API work where getting it slightly wrong costs real money.
agent: implementer
correctnessScorer:
  model: gpt-5.6-luna-extra-high
  runner: cloud-linux-large
configurations:
  - name: opus-5.5
    harness: agentide
    model: claude-opus-5.5-high
  - name: sonnet-5.5
    harness: agentide
    model: claude-sonnet-5.5-high
  - name: claude-sonnet-5.5
    harness: claude-code
    model: claude-sonnet-5.5-high
  - name: gpt-6.2-sol
    harness: agentide
    model: gpt-6.2-sol-high
  - name: gemini-4-hydrogen
    harness: agentide
    model: gemini-4-hydrogen
  - name: codex-gpt-6.2-sol
    harness: codex
    model: gpt-6.2-sol-high
```

### benchmarks/payments-reliability/tasks/idempotent-charges.yaml

```yaml
title: Make card charges idempotent
prompt: >-
  Retried charge requests sometimes create two charges. Add idempotency keys
  so a retry never charges twice.
successCriteria:
  - Two requests with the same key create one charge.
  - Keys expire after 24 hours.
tags: [payments, correctness]
```

### benchmarks/payments-reliability/tasks/refund-rate-limit.yaml

```yaml
title: Limit refunds to 20 per minute per merchant
prompt: >-
  Add a rate limit of 20 refunds per minute for each merchant and return a
  clear error when it is reached.
successCriteria:
  - The 21st refund within a minute is rejected with HTTP 429.
  - Limits are tracked per merchant, not globally.
tags: [payments, rate-limit]
```

### benchmarks/payments-reliability/tasks/webhook-retry-docs.yaml

```yaml
title: Document webhook retries
prompt: >-
  Write the section of the API reference that explains how and when payment
  webhooks are retried.
successCriteria:
  - The retry schedule is listed.
  - The page explains how to deduplicate events.
tags: [docs, payments]
```

### prompts/implement.md

```md
# Implement

Make the change and prove it works.

- Keep the diff focused on the request.
- Add or update a test that fails without the change.
- Run the fast test profile first, then the full suite.
- Open a **draft** pull request with screenshots when the UI changes.
```

### prompts/plan.md

```md
# Plan

Write a plan of one page or less for work that touches more than one service.

- Name every service and migration involved.
- Put risky changes behind a feature flag.
- The plan needs a human approval before **Implement** starts.
```

### prompts/review.md

```md
# Review

Review the pull request as a careful teammate would.

- Check that the change does what the request asked, and nothing more.
- Look for missing tests, logged secrets and personal data.
- Approve, or ask for changes with concrete suggestions. Never merge.
```

### prompts/triage.md

```md
# Triage

Understand the problem before anyone writes code.

1. Reproduce the issue, or explain why it cannot be reproduced.
2. List the files involved and who owns them.
3. Size the change: xs, s, m or l.
4. Ask **at most one** question, and only when the answer changes what gets built.
```

### runners/cloud-linux-large.yaml

```yaml
description: Larger runner for the payments test suite and Android builds.
setupCommands:
  - corepack enable
  - pnpm install --frozen-lockfile
  - go mod download
  - sdkmanager "platforms;android-35"
instanceShape: 8 vCPU · 32 GB
platform: linux/amd64
```

### runners/cloud-linux.yaml

```yaml
description: Standard runner for most work.
setupCommands:
  - corepack enable
  - pnpm install --frozen-lockfile
  - go mod download
instanceShape: 4 vCPU · 16 GB
platform: linux/amd64
```

### scorers/pr-quality/scorer.md

```md
---
name: pr-quality
description: Is the pull request focused and does it come with a test?
agents:
  - implementer
labels:
  - value: pass
    description: A focused pull request with a test that covers the change.
    score: 1
  - value: fail
    description: The pull request mixes concerns or has no test for the change.
    score: 0
passingScore: 1
samplingRate: 1
model: gpt-5.6-luna-extra-high
selfImprovement: true
---

Read the pull request diff and description from the run.

Answer **pass** when the change addresses one concern and includes a test that would fail without it.
Answer **fail** otherwise, and say in one sentence what is missing.
```

### scorers/tests-run/scorer.md

```md
---
name: tests-run
description: Did the worker actually run the tests?
agents:
  - implementer
labels:
  - value: tests_run
    description: The test command and its result are visible in the run.
    score: 1
  - value: tests_skipped
    description: No test command, or the result is missing.
    score: 0
passingScore: 1
samplingRate: 1
model: gpt-5.6-luna-extra-high
selfImprovement: true
---

Look through the commands in the run log.

Answer **tests_run** when a test command ran and its output shows the result.
Answer **tests_skipped** when tests were not run, or only a type check or lint ran.
```

### scorers/triage-clarity/scorer.md

```md
---
name: triage-clarity
description: Does the triage say how to reproduce the problem and where it lives?
agents:
  - triage
labels:
  - value: clear
    description: Reproduction steps and the files involved are stated.
    score: 1
  - value: unclear
    description: Reproduction or files are missing.
    score: 0
passingScore: 1
samplingRate: 0.5
model: gpt-5.6-luna-extra-high
selfImprovement: false
---

Read the triage summary at the end of the run.

Answer **clear** when it lists steps to reproduce and names the files involved.
Answer **unclear** when either is missing.
```

### skills/agentide-architecture/SKILL.md

```md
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
```

### skills/agentide-release/SKILL.md

```md
---
name: agentide-release
description: How AgentIde ships web and mobile releases.
---

# Releasing at AgentIde

- The storefront deploys from `main` several times a day.
- The payments API deploys behind a canary that takes 30 minutes.
- Mobile apps ship every second Tuesday. Cut the release branch on the Thursday before.
- Never merge to a release branch without a linked issue.
```

### skills/agentide-testing/SKILL.md

```md
---
name: agentide-testing
description: Test commands and profiles for each repository.
---

# Testing at AgentIde

- Storefront: `pnpm test --profile fast`, then `pnpm test`.
- Payments API: `go test ./...`. Use `-run` for a single package first.
- Mobile: `./gradlew testDebugUnitTest` and `xcodebuild test -scheme AgentIde`.

Use small fixtures for reconciliation tests. The full ledger fixture takes eight minutes to load.
```

### webhooks/deploy-failures.yaml

```yaml
authMode: hmac-sha256
secretName: DEPLOY_WEBHOOK_SECRET
enabled: true
```
