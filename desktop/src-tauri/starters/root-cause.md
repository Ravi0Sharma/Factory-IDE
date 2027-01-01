---
name: Root cause
description: Find the root cause before proposing a fix. Use for a bug, a failing test or a repair after a failed check
license: MIT, Copyright (c) 2025 Jesse Vincent, shortened for AgentIde
version: obra/superpowers@522986dabe61 systematic-debugging
---

# Root cause

No fix before you know the cause. A fix for a symptom is a failure.

## 1. Investigate

- Read the whole error: message, stack trace, file, line and code. It often holds the answer.
- Reproduce it. If you cannot, gather more data instead of guessing.
- Check what changed: the diff, dependencies, config and environment.
- With several components, find the boundary where the data goes wrong: what goes in, what comes out.
- Trace a bad value back to where it starts. Fix it there.

## 2. Compare

Find similar code in this project that works. List every difference, however small. Do not assume that one cannot matter.

## 3. Test one hypothesis

State it: "X is the cause because Y." Make the smallest change that tests it, one variable at a time. If it was wrong, form a new one. Do not stack fixes.

If you do not understand something, say so.

## 4. Fix

- One change that addresses the cause. No improvements on the side.
- Leave a test that fails without the fix, where that is practical.
- Read the history of earlier attempts first. Never propose a fix that has already failed.
- After three failed fixes, stop. The design is probably wrong, so describe the pattern and ask the user.

## Report

The cause, the evidence for it, the fix and what is still unproven.
