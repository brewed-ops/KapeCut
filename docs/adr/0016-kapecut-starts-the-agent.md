# 0016 KapeCut starts the user's own Agent, in the Project folder only

**Why.** Until now the user started an Agent in a terminal and pasted a prompt (ADR 0005, 0008). Most people who want a video
cannot do that. So a button in KapeCut may now start the Agent the user already has: Claude Code or Codex. This changes that one
point. Files stay the truth: Scenes, the handshake, the Session file and the Activity log work as before, and so does an Agent
started by hand. There is still no server and no account of ours. ADR 0028 adds Google's program and a model by the user's API key.

**What it does.** One **Run** at a time, only after the user pressed a button. `agents.ts` knows each program's flags and reads its
lines, `agent-run.ts` starts and ends it, `agent-bridge.ts` is the page's side. The unmodified program is found on PATH and started
without a window. Its JSON lines become seven events of ours: started, says, does, needs sign-in, plan used up, done, failed. The
last four end a Run, and exactly one of them does. Beside them goes what a page being written says so far, which is no event (ADR 0022). The page gives an Agent's name and a text; never a path, a flag or a program.

**The text is data.** It goes in on standard input, so no command line has it, and slash commands are off in Claude. An npm install on
Windows is a `.cmd`, which only `cmd.exe` runs: that line holds fixed flags and one path of ours, each quoted and escaped.

**It writes in the Project folder only**, and what it may read is in ADR 0024. No mode that skips the permission checks is ever used.

| | Mac | Windows |
|---|---|---|
| Claude Code | file tools: `acceptEdits` and the block on writes outside. Commands: its sandbox, required, with no way out of it | file tools only, **no commands**: it has no sandbox there |
| Codex | `workspace-write` sandbox, never asks | the same, with the sandbox that needs no administrator |

- The one other place is a temp folder made for the Run and removed after it (Claude's sandbox may use its own short one instead).
- A Project that holds the home folder or KapeCut's app data is refused, as "in the Project" would then be everything.
- **The user's own settings, hooks, plugins and servers are not loaded**, nor those in the Project. Their lists add to ours: an extra
  folder or allowed command there would let a Run write elsewhere, and a hook runs outside any sandbox. The price: a model, a
  proxy or a company's provider set there is not used. The sign-in is, and so are those names in the environment that a program or the sign-in needs (ADR 0024). A company's managed
  settings always load; when they or anything like them break a Run, the user is told it is that.

**It never** asks for, reads, copies or stores a password, key or token, and never signs in for the user: "needs sign-in" is an event,
and signing in is the program's own (#112). The Agent's words lose what looks like a key, token or email address before the page gets
them. The log, `agent-log.jsonl` in app data, has a time, the Agent, the event and a fixed reason: no words, file names or errors.
What the Agents keep about their own sessions is theirs, as when started by hand.

**Connect your AI** (#112, `connect.ts`) makes one ready. It runs the maker's own one-line installer unchanged (it goes in the user's own
folders, no administrator), then the program's own sign-in command, which opens the maker's page and hears from that page itself.
KapeCut has no sign-in page, passes on no code and shows no link: what the programs print is only looked through for why they failed,
and is not kept. Whether one is signed in is asked of its status command. Claude's answer also says the plan; Codex's does not,
so there a plan that does not work shows only when a Run ends (`wrong-plan`). Without the user's pick the only one that is ready is
used, and named; a pick that is signed out is never swapped for another account.
**Never chosen in silence.** With both signed in and none picked, KapeCut asks at the first Start, study or Ask. It used to take ChatGPT, the first in its
list, without a word: the owner, with both signed in, could not tell where to choose. So the AI that will work is named beside Start, Study and Ask, with a
list to change it (`connect/pick-ui.ts`), the same setting and list as in Settings. It shows what was known last and is put right once the programs have answered
(`connect/ais.ts`); main asks them again before anything starts. A pick while one works counts from the next thing asked: each request in a Run is done by the AI
that was picked when it was asked, and Start or Go on gives all that waits to the one in use. When a plan is used up or a sign-in ended, the other one is offered by
name when it is signed in, and goes on from the same files. The makers' rules and prices change: what the dialog says of
accounts is in `src/renderer/connect/words.ts` with the day it was read. Look again before each release.
Ending a sign-in ends that program alone, as the browser may be its child. After an npm install on Windows that program is three (cmd,
node and the Agent), found by parent and by name: ended is what has one of those names, and never the browser.

**Start** (#119, `renderer/agent/run-ui.ts`) is one for both ways a film begins: `connect()`, then a Run with the film prompt
(`filmPrompt`). That prompt names files and holds no word of the user: what they wrote is in the brief (ADR 0018). It says that nobody can
answer; what the Agent then decides by itself is in SKILL.md, "KapeCut started you", so it can grow without the prompt. The page keeps no
state of a Run: it hears the news again after a reload, and `run-view.ts` makes the words from them. It says only what the Agent did,
once it did it. A Run may start the program several times, and KapeCut draws and checks the film for it (ADR 0021).

**Since ADR 0042** the user can have the next AI of their list go on by itself when one is used up. Off, it is as written here.

**Ending.** Stop, opening another Project (after a question) and quitting (without one) end the program and all it started. On a Mac it gets
a polite end, then everything seen under it is ended, by parent and by process group, as Agents give commands a group of their
own. On Windows it is `taskkill /t`. A Run without a word for 15 minutes is ended too. A page that reloads keeps the Run and hears it all again.

**Known limits.** A program that left its parent and its group between two looks (2 seconds) is not found on a Mac. On Windows, what is still
at work after the Agent ended by itself is not found. KapeCut killed by force ends nothing.

Considered: the makers' SDKs (a copy of the program inside KapeCut, not the one the user installed and signed in to); a terminal window
(what this replaces); a Run with the user's own settings (nothing could be promised about where it writes); `--restricted` in Claude
(it reads only in the Project, so not our instructions).
