---
description: Run a Gemini code review on git changes (1M context, sees full codebase)
argument-hint: '[--base <ref>] [--json]'
allowed-tools: Bash(node:*), Bash(git:*)
---

Run a Gemini code review through the companion script.

Raw arguments:
`$ARGUMENTS`

Rules:
- This command is review-only. Do NOT fix issues or apply patches.
- Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-companion.mjs" review $ARGUMENTS
```

- Default reviews changes since HEAD~1. Use `--base main` for branch review.
- Return the output verbatim.
- After presenting findings, STOP. Ask the user which issues to fix before touching code.
