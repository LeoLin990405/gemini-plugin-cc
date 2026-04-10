---
description: Check whether Gemini CLI is installed and authenticated
argument-hint: '[--json]'
allowed-tools: Bash(node:*), Bash(gemini:*), AskUserQuestion
---

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-companion.mjs" setup $ARGUMENTS
```

If Gemini CLI is unavailable and npm/brew is available:
- Use `AskUserQuestion` exactly once to ask whether Claude should install it.
- Options:
  - `Install via Homebrew (Recommended)`
  - `Install via npm`
  - `Skip for now`
- If Homebrew: `brew install gemini-cli`
- If npm: `npm install -g @google/gemini-cli`
- Then rerun setup.

If Gemini is installed but not authenticated:
- Tell the user to run `!gemini auth login` or set `GOOGLE_API_KEY`.

Present the final setup output to the user.
