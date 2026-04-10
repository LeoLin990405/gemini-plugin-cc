---
description: Delegate a research or analysis task to Gemini for a second opinion
argument-hint: '<what Gemini should investigate or analyze>'
context: fork
allowed-tools: Bash(node:*)
---

Route this request to the `gemini:gemini-dispatch` subagent.
The final user-visible response must be Gemini's output verbatim.

Raw user request:
$ARGUMENTS

Rules:
- This is for delegation, not for Claude to solve.
- The subagent uses ONE Bash call to invoke the companion script.
- Return the output verbatim.
- If Gemini is unavailable, direct the user to `/gemini:setup`.
