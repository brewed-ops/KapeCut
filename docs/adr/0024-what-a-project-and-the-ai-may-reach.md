# 0024 What a Project and the user's AI may reach

A Project can come from anyone, and its Scenes are programs. The user's AI reads what is in it. So both are kept to the Project, by
rules that do not depend on what a page or a file says. This narrows ADR 0003, 0016 and 0019.

## A Project KapeCut does not know is asked about once

A Scene shares the app page's origin (ADR 0001): it can press what the user can press. So before anything of a folder is served, watched or
given to the AI, main asks in a window of the system (`src/main/trust.ts`): is it from you or from somebody you trust? Not opening it is
what Return and Escape do, and nothing happens to the folder. A request for the AI that waits in the folder is shown in that question, as it would
otherwise count as the user's own.

- **Known** is a folder KapeCut made, one the user said yes to, one that had no film in it when it was opened, and one that KapeCut is started with
  (`KAPECUT_PROJECT`, which a packaged app ignores). When a KapeCut that asks starts for the first time, all on the list of recent Projects are known: the user worked in them.
  An older one that is not on that list any more is asked about once.
- **The list is in app data**, `known-projects.json`, never in the folder, where whoever made it could write it.
- **A folder is known by the number the disk gives it and when it was made.** Renamed, or moved on the same disk, it stays known. Copied, or on another disk or
  computer, it is asked about once. Another folder in the place of a known one is a new one.
- Every way in goes through `openProject`: the menu, the recent ones, a drop, a new one and Home (ADR 0034), which runs no film for its still that is not on this list.

After a yes the Scenes of that folder can do all a Scene can. There is no half trust: a film that may not run cannot be shown.

## Scenes have no internet and no permissions

Every answer of `kapecut://` has a Content-Security-Policy (`src/main/outside.ts`): files of the app and the Project, `data:` and `blob:`. Scripts
and styles in the page, `eval`, workers and WASM stay, as Scenes and the libraries they bring use them. A policy does not cover all (`preconnect`,
WebRTC), so the session of the pages also has a proxy that is not there. What KapeCut fetches itself goes over a session of its own, which no page is in.
Every request for a permission is refused, in every session, but one: the window's own page may show the film on the full screen. A Scene may not. The clipboard is main's.

A Scene that asks for something outside gets the Scene error, with the address and what to do: save the file in the Project. The browser keeps what it
refused, so `openScene` sees it also when it happened while the page loaded. The final check fails such a Scene too. This changes older films: one that
took a font from the web drew before, and now says so.

The hidden window that checks the film (ADR 0021) is under the same policy and in the same session. Its preload gives its page three messages to main and nothing else,
main answers only that window's top page, and a dialog, a new window or a page of another address is refused.

## What the AI may read

| | Mac | Windows |
|---|---|---|
| Claude Code | file tools: the Project and the instructions. Commands: nothing in the home folder but those, the run's temp folder and the programs they start | file tools as on a Mac, no commands |
| Codex 0.138 or newer | a permission profile: the Project, the instructions, the temp folder, the system and the programs | **all the user can read** |
| Codex, older | **all the user can read** | the same |
| Google's Antigravity CLI (ADR 0028) | the Project and the instructions, no commands | the same, by its own rules alone |
| A model by API key (ADR 0028) | the Project and the instructions, no commands | the same |

All but the study of a video also reach the web, by KapeCut's own tools and their makers' search (ADR 0037). For the two rows in bold that is narrower, so that no file of the user's
goes out in an address. Commands have no network, as before.

- **Not solved: Codex on Windows, and an older one.** It writes in the Project only, as before, but can read other files. Its makers say profiles work on Windows; that
  was not tried, and a run that does not start there is worse to find out from users. No other version is refused.
- **A version not said** is not an older one: it is asked twice, and a run whose program still does not say it ends there, as its files could not be limited for sure.
- **What is not in the home folder** Claude's commands can still read on a Mac: other disks, `/Applications`, Homebrew's folder.
- **Programs in the home folder** (nvm, fnm, volta, Homebrew there, KapeCut's own ffmpeg) are named one by one, by what is on PATH (`toolFolders`).
- **What it reads goes to its maker.** That is how it works. The screens say so where the user presses Start and where captions are asked for.
- `blockReadsOutsideWorkingDirectories` in Claude does the same in one word, but Claude then refuses most commands with `node` or a variable in them.
- **Codex took an `AGENTS.md` in the Project as its instructions.** Now it does not. Claude never read the Project's `CLAUDE.md` when KapeCut started it.

**Skills** (ADR 0038) are copied into the Project, so this table stays as it is.

**The environment** is a list of names (`itsEnv`), not all but a few: what programs need to start, the language, proxy and certificates, and the AI's own
sign-in. A cloud account (`AWS_`, `GOOGLE_`, `AZURE_`) goes along only when Claude is set to use it. Commands do not get the sign-in either. It
breaks for whoever steers their AI by a variable of another name: a line in `ITS` mends that.

**On Windows** a plain program name is looked for on PATH only, never first in the folder it works in, which is the Project.

**Try it again with each new version** of the programs: `node scripts/check-ai-reads.mjs`, and `node scripts/check-ai-reads.mjs agy` for Google's. It starts the installed ones with KapeCut's own flags against a
server of its own, so no model and no account is used, and says what was reached. Tried on 2026-12-30 with Claude Code 2.1.358 and Codex 0.178.0, 0.138.0 (all as in the table) and 0.137.0 (runs, and reads all). The same three on 2026-12-31 with KapeCut's own tools, and Google's 1.6.7.

Considered: Scenes on an origin of their own. The app draws, checks and exports them by calling into the page (ADR 0001, 0002), at every Frame: all of that would become messages.
Considered: a mark in each request instead of one question for the folder. A Scene of the same folder could press Ask as well, so the folder is what has to be trusted.
