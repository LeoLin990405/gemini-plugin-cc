#!/usr/bin/env node

/**
 * gemini-companion.mjs — Bridge between Claude Code and Gemini CLI
 *
 * Subcommands:
 *   setup [--json]          Check Gemini CLI availability and auth
 *   task [--model <m>] [--json] [--timeout <s>] <prompt>   Run a Gemini task
 *   review [--base <ref>] [--json]                          Review git changes
 *   analyze <file> [--json]                                 Analyze a file (long-context)
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const DEFAULT_TIMEOUT_MS = 300_000; // 5 min
const DEFAULT_MODEL = null; // let Gemini CLI pick its default

// ── Helpers ─────────────────────────────────────────────────────────────────

function geminiAvailable() {
  const result = spawnSync("gemini", ["--version"], {
    timeout: 10_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status === 0) {
    const version = (result.stdout ?? "").toString().trim();
    return { available: true, detail: version };
  }
  return {
    available: false,
    detail: (result.stderr ?? "").toString().trim() || result.error?.message || "not found",
  };
}

function geminiAuth() {
  // Gemini CLI stores auth in ~/.gemini or uses GOOGLE_API_KEY
  const hasApiKey = Boolean(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY);
  const configDir = path.join(process.env.HOME || "", ".gemini");
  const hasConfig = fs.existsSync(configDir);

  if (hasApiKey) return { loggedIn: true, method: "api-key" };
  if (hasConfig) return { loggedIn: true, method: "oauth" };
  return { loggedIn: false, method: null };
}

function runGemini(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("gemini", args, {
      cwd: opts.cwd || process.cwd(),
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: opts.timeout || DEFAULT_TIMEOUT_MS,
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });

    if (opts.stdin) {
      child.stdin.write(opts.stdin);
      child.stdin.end();
    } else {
      child.stdin.end();
    }

    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Gemini timed out after ${(opts.timeout || DEFAULT_TIMEOUT_MS) / 1000}s`));
    }, opts.timeout || DEFAULT_TIMEOUT_MS);

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function parseArgs(argv) {
  const opts = {};
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") { opts.json = true; }
    else if (arg === "--model" && argv[i + 1]) { opts.model = argv[++i]; }
    else if (arg === "--base" && argv[i + 1]) { opts.base = argv[++i]; }
    else if (arg === "--timeout" && argv[i + 1]) { opts.timeout = parseInt(argv[++i], 10) * 1000; }
    else if (arg === "--cwd" && argv[i + 1]) { opts.cwd = argv[++i]; }
    else if (arg === "--yolo") { opts.yolo = true; }
    else if (!arg.startsWith("--")) { positionals.push(arg); }
  }

  return { opts, positionals };
}

// ── Commands ────────────────────────────────────────────────────────────────

async function handleSetup(argv) {
  const { opts } = parseArgs(argv);
  const status = geminiAvailable();
  const auth = geminiAuth();

  const report = {
    ready: status.available && auth.loggedIn,
    gemini: status,
    auth,
    nextSteps: [],
  };

  if (!status.available) {
    report.nextSteps.push("Install Gemini CLI: brew install gemini-cli (or npm i -g @google/gemini-cli)");
  }
  if (status.available && !auth.loggedIn) {
    report.nextSteps.push("Authenticate: run `!gemini auth login` or set GOOGLE_API_KEY");
  }

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Gemini Plugin Setup — ${report.ready ? "Ready" : "Not Ready"}\n`);
    console.log(`  ${status.available ? "✓" : "✗"} Gemini CLI    ${status.available ? status.detail : `(${status.detail})`}`);
    console.log(`  ${auth.loggedIn ? "✓" : "✗"} Auth           ${auth.loggedIn ? auth.method : "not authenticated"}`);
    if (report.nextSteps.length > 0) {
      console.log(`\nNext steps:`);
      for (const step of report.nextSteps) console.log(`  → ${step}`);
    }
  }
}

async function handleTask(argv) {
  const { opts, positionals } = parseArgs(argv);
  const prompt = positionals.join(" ").trim();

  if (!prompt) {
    console.error("No prompt provided. Usage: gemini-companion.mjs task <prompt>");
    process.exitCode = 1;
    return;
  }

  const check = geminiAvailable();
  if (!check.available) {
    const msg = `Gemini CLI not available: ${check.detail}. Run /gemini:setup.`;
    if (opts.json) console.log(JSON.stringify({ error: msg }));
    else console.error(msg);
    process.exitCode = 1;
    return;
  }

  const args = ["-p", prompt];
  if (opts.model) args.push("-m", opts.model);
  if (opts.json) args.push("--output-format", "json");
  if (opts.yolo) args.push("--yolo");

  if (!opts.json) {
    process.stderr.write(`[gemini] Dispatching to Gemini${opts.model ? ` (${opts.model})` : ""}...\n`);
  }

  try {
    const result = await runGemini(args, {
      cwd: opts.cwd,
      timeout: opts.timeout,
    });

    if (opts.json) {
      // Parse Gemini's JSON output and extract assistant response
      try {
        const parsed = JSON.parse(result.stdout);
        const response = (parsed.messages || [])
          .filter((m) => m.role === "assistant")
          .map((m) => m.content)
          .join("\n");
        console.log(JSON.stringify({
          model: opts.model || "default",
          exitCode: result.code,
          response,
          raw: parsed,
        }, null, 2));
      } catch {
        console.log(JSON.stringify({
          model: opts.model || "default",
          exitCode: result.code,
          stdout: result.stdout,
          stderr: result.stderr,
        }, null, 2));
      }
    } else {
      // Text mode — extract response from Gemini output
      if (result.stdout) {
        // Gemini text output includes noise (keychain warnings, etc.)
        // Filter to meaningful lines
        const lines = result.stdout.split("\n").filter(
          (l) => !l.includes("Keychain") && !l.includes("FileKeychain") && !l.includes("Loaded cached")
        );
        process.stdout.write(lines.join("\n"));
      }
      if (result.code !== 0 && result.stderr) {
        const errLines = result.stderr.split("\n").filter(
          (l) => !l.includes("Keychain") && !l.includes("FileKeychain") && !l.includes("Loaded cached")
        );
        if (errLines.join("").trim()) {
          process.stderr.write(`\n[gemini] exited with code ${result.code}\n`);
          process.stderr.write(errLines.join("\n").slice(0, 500));
        }
      }
    }

    if (result.code !== 0) process.exitCode = result.code;
  } catch (err) {
    const msg = err.message || String(err);
    if (opts.json) console.log(JSON.stringify({ error: msg }));
    else console.error(`[gemini] Error: ${msg}`);
    process.exitCode = 1;
  }
}

async function handleReview(argv) {
  const { opts } = parseArgs(argv);
  const base = opts.base || "HEAD~1";

  // Collect git diff
  const diffResult = spawnSync("git", ["diff", `${base}...HEAD`], {
    cwd: opts.cwd || process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  });

  if (diffResult.status !== 0) {
    console.error(`Failed to get git diff: ${(diffResult.stderr || "").toString()}`);
    process.exitCode = 1;
    return;
  }

  const diff = diffResult.stdout.toString();
  if (!diff.trim()) {
    console.log("No changes to review.");
    return;
  }

  const prompt = `You are a senior code reviewer with expertise in security, performance, and correctness.

Review the following git diff carefully. For each issue found, report:
- Severity (critical/high/medium/low)
- File and line
- Description
- Suggested fix

If no issues found, say so explicitly.

\`\`\`diff
${diff.slice(0, 500_000)}
\`\`\``;

  const args = ["-p", prompt];
  if (opts.model) args.push("-m", opts.model);

  if (!opts.json) process.stderr.write(`[gemini] Reviewing changes since ${base}...\n`);

  try {
    const result = await runGemini(args, { cwd: opts.cwd, timeout: opts.timeout || 600_000 });
    const lines = result.stdout.split("\n").filter(
      (l) => !l.includes("Keychain") && !l.includes("FileKeychain") && !l.includes("Loaded cached")
    );
    process.stdout.write(lines.join("\n"));
  } catch (err) {
    console.error(`[gemini] Review error: ${err.message}`);
    process.exitCode = 1;
  }
}

async function handleAnalyze(argv) {
  const { opts, positionals } = parseArgs(argv);
  const filePath = positionals[0];

  if (!filePath) {
    console.error("Usage: gemini-companion.mjs analyze <file-path> [--json]");
    process.exitCode = 1;
    return;
  }

  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    console.error(`File not found: ${resolved}`);
    process.exitCode = 1;
    return;
  }

  const content = fs.readFileSync(resolved, "utf8");
  const ext = path.extname(resolved);
  const size = (content.length / 1024).toFixed(1);

  const prompt = `Analyze the following file (${path.basename(resolved)}, ${size}KB).

Provide:
1. Summary of what this file does
2. Key components/functions/classes
3. Potential issues (bugs, security, performance)
4. Suggestions for improvement

\`\`\`${ext.slice(1) || "text"}
${content.slice(0, 800_000)}
\`\`\``;

  const args = ["-p", prompt];
  if (opts.model) args.push("-m", opts.model);

  if (!opts.json) process.stderr.write(`[gemini] Analyzing ${path.basename(resolved)} (${size}KB)...\n`);

  try {
    const result = await runGemini(args, { timeout: opts.timeout || 600_000 });
    const lines = result.stdout.split("\n").filter(
      (l) => !l.includes("Keychain") && !l.includes("FileKeychain") && !l.includes("Loaded cached")
    );
    process.stdout.write(lines.join("\n"));
  } catch (err) {
    console.error(`[gemini] Analysis error: ${err.message}`);
    process.exitCode = 1;
  }
}

function printUsage() {
  console.log([
    "Usage:",
    "  node gemini-companion.mjs setup [--json]",
    "  node gemini-companion.mjs task [--model <m>] [--timeout <s>] [--json] <prompt>",
    "  node gemini-companion.mjs review [--base <ref>] [--json]",
    "  node gemini-companion.mjs analyze <file> [--json]",
  ].join("\n"));
}

// ── Main ────────────────────────────────────────────────────────────────────

const [subcommand, ...argv] = process.argv.slice(2);

switch (subcommand) {
  case "setup":   await handleSetup(argv); break;
  case "task":    await handleTask(argv); break;
  case "review":  await handleReview(argv); break;
  case "analyze": await handleAnalyze(argv); break;
  case "help": case "--help": case undefined: printUsage(); break;
  default:
    console.error(`Unknown subcommand: ${subcommand}`);
    printUsage();
    process.exitCode = 1;
}
