---
description: Send a task to Gemini (1M context, research, cross-model review)
argument-hint: '<task prompt>'
context: fork
allowed-tools: Bash(node:*)
---

Route this request to the `gemini:gemini-dispatch` subagent.
The final user-visible response must be Gemini's output verbatim.

Raw user request:
$ARGUMENTS

Rules:
- The subagent forwards the task to Gemini via the companion script.
- Return the output verbatim. Do not paraphrase or add commentary.
- If the user did not supply a request, ask what they need.
