# KapeCut

A desktop video editor where the user's own AI writes every Scene as code. The user says what the video is about or drops in one they
like, the AI builds the Scenes, the user asks for changes, pins Notes on Frames or moves things by hand, and exports an MP4. No AI image
or video model.

| Decision | Choice |
|---|---|
| Shell | Desktop app (Electron) for Mac and Windows |
| Look | Ink + amber + grain, one accent colour. Before any UI work, read `docs/design/look.md` |
| Formats | 9:16, 16:9 and 1:1, a safe zone guide for 9:16, captions from the user's voice |
| Licence | MIT with the Commons Clause: free, anyone may change it, nobody may sell it. Say "free" or "source available", no other name for it |

The words are in `GLOSSARY.md`, the decisions in `docs/adr/`. How a change goes from issue to merge: `docs/agents/workflow.md`.

## Rules

- The repo is public. No secrets, private paths or personal data, and no names of products, people or videos a look was taken from.
- Write a plain hyphen, never a long dash: CI refuses one.
- `skills/`, `scripts/` and `examples/` are deliberate top-level folders, outside `src/`.
- The smallest change that fully solves the issue: no abstractions or options nobody asked for, reuse before adding. Every change starts
  with a failing test. What a reviewer looks for is in `CODING_STANDARDS.md`.
- A new ADR takes the next number on origin/main: `git fetch` first.
- Icons are Jiggicons (paid, licensed for KapeCut), all in `src/renderer/icons.ts`: copy in only the icons the app
  uses, never the whole set. LICENSE excludes them.
- e2e: before writing or debugging an e2e test, a shot or any app launcher, read `docs/agents/e2e.md`.
- Throwaway scripts, logs and shots go in `.scratch/` (gitignored).
- What holds for you or your computer only goes in `CLAUDE.local.md` (gitignored).

## More for agents

In `docs/agents/`: `release.md` (a new version: what is new is written once, in `CHANGELOG.md`), `issue-tracker.md` (GitHub Issues via `gh`), `triage-labels.md` (the five labels).
Making a Template from a video (`npm run template:video`, `npm run template:check`): follow `template-from-video.md` there.
