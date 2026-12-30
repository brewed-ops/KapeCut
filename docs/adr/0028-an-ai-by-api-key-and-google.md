# 0028 An AI by API key, and Google's program

**Why.** KapeCut worked with Claude Code and Codex only (ADR 0016). People ask for Gemini, DeepSeek and others. Two ways are new: a model by the user's own API key, for
which KapeCut has a small agent of its own, and Google's Antigravity CLI (`agy`), which it starts as it starts the other two.

## A model by API key

**One language, many services.** The chat completions of OpenAI, with tools, is what DeepSeek, Gemini, OpenRouter, Grok, Ollama and LM Studio all speak. So one agent
(`src/main/key/`) serves them all. The addresses and models are in `src/renderer/connect/services.ts` with the makers' pages they are from and the day they were read: look again
before each release. At most two models each, the first being the one to begin with.

**It works in the main process.** A packaged KapeCut does not run as plain Node (a fuse), and there is nothing to start: `run.ts` asks the model, does what it asks for and asks
again. It tells what happens in the same lines as Claude's program, so all that hears a Run (ADR 0022, 0027) works as it is.

**Five tools and no commands**: read, write, edit, list and search. `files.ts` follows each path through every link before it does anything. The Project can be read and written, the
instructions read, and that is all. `.git` and hidden files are refused but for `.kapecut`. KapeCut checks the film itself (ADR 0021), so nothing needs a shell.

**The key.**

- It is sealed by the system (`safeStorage`) in app data, readable by the user only, together with the address it was given for. It is sent to no other: another address asks for
  the key again, and an answer that points elsewhere is not followed.
- When the system cannot seal it, it is never written. KapeCut keeps it until it closes, and says so.
- It is in no Project, log, prompt, command line or error text. The page learns that there is one, for which service and model, and never gets it back.
- The address begins with `https://`, but for this computer itself. An address of the user's own that is not on this computer is asked about in a window of the
  system: a Scene can press what the user can (ADR 0024), and must not send the film elsewhere.
- **Not solved**: while a key is typed it is in the page, where a Scene of the open Project could read it. Projects are asked about before they open for that reason (ADR 0024).

**A model that cannot see** still makes a film. KapeCut knows it from the maker's page, or asks an unknown one for the colour of a small picture. It says so before Start, and tells the model.

**When it goes wrong.** Busy or no internet: it tries again by itself, for about three and a half minutes, or as long as the service asks for up to five. A wrong key, no credit, a used up limit and a
missing model each end the Run in words of their own. A long talk loses its oldest pictures and files first. After 250 turns it ends.

## Google's program

**The user's own Google account, in Google's own program.** Its terms let another program start it as it is, and forbid using its sign-in elsewhere. So KapeCut runs the maker's
installer, then `agy login`, and never opens what that program keeps. The choice says that Google decides what is allowed with it.

**Kept to the Project, without touching the user's settings.** `--settings` gives this Run its rules: write in the Project, read the instructions, and no commands, servers or web. They take
the place of the user's own rules, for this Run only. No mode that skips the questions is used.

- **It starts in the Run's temp folder, not in the Project.** Started in the Project, or given it with `--add-dir`, it runs a `hooks.json` and an `mcp_config.json` found there without
  a question. So the Project is only in the rules, and the prompt says where it is and what is in it.
- **The user's own hooks and servers** would still run, outside of any rule. The system's `sandbox-exec` lets it start nothing but itself and `security`, which it needs for its sign-in.
- A refusal ends its turn without a word. KapeCut then says that this is closed and to go on, at most 20 times.

**On a Mac only.** Windows has nothing like `sandbox-exec` that could be put around it, so there a hook of the user would run. It is not offered there or on Linux.

Tried on 2026-12-31 with version 1.6.6, no account and a stand-in for the model: `node scripts/check-ai-reads.mjs agy`. **Not tried: a real sign-in.** Run it again with each new version, as that program is
young and changes often.

Considered: OpenCode or another program for all services (one more thing to install, with a shell and settings of its own); each maker's own library (several of them, for one and the same request);
Gemini by the sign-in of `agy` (Google forbids it).
