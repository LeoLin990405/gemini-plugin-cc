---
description: Analyze a file with Gemini's 1M token context (ideal for large files)
argument-hint: '<file-path> [--json]'
allowed-tools: Bash(node:*)
---

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-companion.mjs" analyze $ARGUMENTS
```

Return the output verbatim. Do not paraphrase or add commentary.
If the file is not found, report the error.

This is especially useful for:
- Files too large for Claude's working memory
- Full codebase analysis (concatenate multiple files)
- Long documents, research papers, log files
