---
name: TDD
description: Write a failing test before the fix. Use for a bug with a clear, cheap test path, or when the user asks for a regression test
license: MIT, Copyright (c) 2026 Lauren Tan, shortened for AgentIde
version: cursor/plugins pstack@6806285baa69
---

# TDD bug fix

Make the broken behavior executable before you change production code. The goal is a focused regression test that fails before the fix and passes after it.

Prefer no new test over a bad one. A bad test mostly tests mocks, encodes current implementation details, depends on timing or unrelated state, or needs expensive setup for a small fix. Then use the closest useful check instead: a targeted script, a log assertion or a focused integration check.

1. **Understand the bug.** Name the intended behavior, the current behavior and the smallest reproduction.
2. **Choose the narrowest check.** Prefer the kind of test this code path already has.
3. **Write the failing test first.** It states the intended behavior and does not mirror the implementation.
4. **Run it before the fix.** It must fail for the intended reason. Otherwise correct the test first.
5. **Fix the bug** with the smallest change that keeps nearby contracts.
6. **Run it again** and see it pass.

If this station is read-only, skip steps 4 and 6. Propose the test and the fix together, and say why the test fails without the fix. Verify runs it.

- Do not change a test to match a wrong implementation, and do not weaken an assertion unless the expected behavior has really changed.
- Make the test deterministic: fixed time, fixed seed, no network and no dependence on test order.
- Report the failing-before and passing-after evidence. If you have none, say so.
