# 0028 An AI by API key, and Google's program

**Why.** KapeCut worked with Claude Code and Codex only (ADR 0016). People ask for Gemini, DeepSeek and others. Two ways are new: a model by the user's own API key, for
which KapeCut has a small agent of its own, and Google's Antigravity CLI (`agy`), which it starts as it starts the other two.

## A model by API key

**One language, many services.** The chat completions of OpenAI, with tools, is what DeepSeek, Gemini, OpenRouter, Grok, Ollama and LM Studio all speak. So one agent
(`src/main/key/`) serves them all. The addresses and models are in `src/renderer/connect/services.ts` with the makers' pages they are from and the day they were read: look again
before each release. At most two models each, the first being the one to begin with.

**It works in the main process.** A packaged KapeCut does not run as plain Node (a fuse), and there is nothing to start: `run.ts` asks the model, does what it asks for and asks
again. It tells what happens in the same lines as Claude's program, so all that hears a Run (ADR 0022, 0027) works as it is.

**Five tools and no commands**: read, write, edit, list and search. For a film three more, for the web and its clips (ADR 0037). `files.ts` follows each path through every link before it does anything. The Project can be read and written, the
instructions read, and that is all. `.git` and hidden files are refused but for `.kapecut`. KapeCut checks the film itself (ADR 0021), so nothing needs a shell.

**The key.**

- It is sealed by the system (`safeStorage`) in app data, readable by the user only, together with the address it was given for. It is sent to no other: another address asks for
  the key again, and an answer that points elsewhere is not followed.
- When the system cannot seal it, it is never written. KapeCut keeps it until it closes, and says so.
- It is in no Project, log, prompt, command line or error text. The page learns that there is one, for which service and model, and never gets it back.
- The address begins with `https://`, but for this computer itself.

**It is typed in a window of its own** (`src/main/key/window.ts`). A Scene shares the editor's page (ADR 0024) and reads all that is typed there, so the key never comes into that page.

- The window has a process, a session and a preload of its own. Only files of the app load in it: its session answers no request for a file of a Project or a Template, and its policy
  lets no script, style or address in from elsewhere. It opens no other page or window.
- What it asks of main is heard from that window alone. The editor's page can ask for the window to open, and hears whether a key was taken. It can also ask
  which service and model there is. No message it can send gives it the key, names an address or takes the key out.
- The window is over the editor, which gets no keys or clicks meanwhile.
- A key that is kept is not shown there either, and never goes with a new address: that takes the key typed again. So an address is asked for where no Scene can press, and needs no question by the system.
- `src/e2e/key-ai.e2e.ts` has a Scene that tries: it listens to the whole page and looks for the key in the bridge, files, frames, windows, the clipboard and what the page stores, while the key is typed and after.
- **What stays**: a Scene can draw a form that looks like ours in the editor's page. No code can stop that. The real one is a window with a title bar.

Considered: the form in a frame in the editor's page (a Scene could cover it, take the keyboard, or swap it for its own); a question by the system (it has no field to type in).

**A model that cannot see** still makes a film. KapeCut knows it from the maker's page, or asks an unknown one for the colour of a small picture. It says so before Start, and tells the model.

**When it goes wrong.** Busy or no internet: it tries again by itself, for about three and a half minutes, or as long as the service asks for up to five. A wrong key, no credit, a used up limit and a
missing model each end the Run in words of their own. A long talk loses its oldest pictures and files first. After 250 turns it ends. It ends much sooner when nothing gets done:
three answers in a row that were cut off, or six that only failed or did again what was done, as each is paid for.

## Google's program

**The user's own Google account, in Google's own program.** Its terms let another program start it as it is, and forbid using its sign-in elsewhere. So KapeCut runs the maker's
installer, then `agy login`, and never opens what that program keeps. The choice says that Google decides what is allowed with it.

**It lives in a home folder of KapeCut's own** (`agyLives`), in app data. The program finds its settings, hooks, servers and rules by the home folder, so there it finds none of the user's, on any
system, and what the user has set up for it stays as it is.

- `agy login` opens the browser and hears from the page itself, so there is no terminal and no code to copy. KapeCut never opens, copies or sends what it keeps of the sign-in, and the AI cannot read it.
- **On a Mac** the sign-in is in a file in that home, in a folder only the user can open: the system's keychain is found by the home folder, so not from there. It is KapeCut's alone, also when the user has the program.
- **On Windows** it is in the Credential Manager, which knows one for the whole user: who is signed in to the program already is so in KapeCut, and another account there is another one here. Tried with a made-up one.
  `agy login` itself gets the user's own home there, as the browser it opens takes the home of whoever opens it and would know none of the user's accounts.
- **On Windows when that store cannot be used** (#149) the program falls back to a file in the home it was started with. Its own texts name three reasons: the store is not there, it does not answer in time, or the sign-in is too large for it. After
  `agy login` that is the user's home, where KapeCut does not look. So when the sign-in ended well and `agy login --status` in KapeCut's home says no, KapeCut says that it cannot use that sign-in and asks for one more. That one, and all after it, is made as
  on a Mac: in KapeCut's home, kept in a file there. The browser may open without the user's accounts that one time. It is noted in that home (`own-sign-in`), so nobody who is signed in through the store is asked again.
  Tried with a stand-in only: neither the cause nor the second sign-in was seen on a real Windows computer.

**Kept to the Project.** `--settings` gives this Run its rules: write in the Project, read the instructions, and nothing else. No mode that skips the questions is used.

- **It has tools for files and no other**, but for a film its web search and KapeCut's own three (ADR 0037). An agent file in that home names them. The rules alone left it a web search and helpers. Without that file it does not start.
- **It starts in the Run's temp folder, not in the Project.** Started in the Project, or given it with `--add-dir`, it runs a `hooks.json` and an `mcp_config.json` found there without
  a question. So the Project is only in the rules, and the prompt says where it is and what is in it.
- **It cannot write in that temp folder**, or it could put a `hooks.json` there itself.
- **`.git` under every spelling.** Its rules mind capitals and the disk does not, so all eight are named.
- A refusal ends its turn without a word. KapeCut then says that this is closed and to go on, at most 20 times.
- One older than 1.6.6, the version that was tried, is not started: KapeCut offers to get the new one.

**On a Mac there is a second wall**: the system's `sandbox-exec` lets it start no other program. **Windows has nothing like it**, so there the program's own rules are all there is. All of the checks below hold on a Mac
without that wall too. It is not offered on Linux, where it was not tried.

Tried on 2026-12-31 with version 1.6.6, no account and a stand-in for the model, on a Mac and on Windows Server (GitHub's `windows-latest`): `node scripts/check-ai-reads.mjs agy`. It tries files elsewhere (by `..`, links,
capitals, and on Windows junctions, shares, other disks, short names and device paths), `.git`, the temp folder, its own home, commands, helpers, the web, and hooks, servers and rules of the Project and the user. **Not tried: a real
sign-in**, and a whole film with it on Windows. Run it again with each new version, as that program is young and changes often.

Considered: OpenCode or another program for all services (one more thing to install, with a shell and settings of its own); each maker's own library (several of them, for one and the same request);
Gemini by the sign-in of `agy` (Google forbids it).
For a sign-in that is in the user's home: copying or linking that file (KapeCut would handle a secret that it promises never to touch, and two copies of it can sign each other out as it is renewed); the user's home for the Runs (their hooks, servers and
rules would come along); `agy login --no-browser` (a code to copy).
`agy acp`, which speaks the Agent Client Protocol and asks KapeCut before it acts (tried: it asks for commands, for every write and for a read elsewhere, but not for a read in its folder or a web search, a refusal ends its turn
as well, and it takes no `--settings`; so no stricter, for a second way to run); getting the program from its release list without the maker's installer (Google's pages tell only of the installer, which checks the
file as well, and that list has the newest version only).
