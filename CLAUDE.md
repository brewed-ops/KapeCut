# KapeCut

A desktop video editor where Claude writes every scene as code. You hand it references and a direction, it builds
the scenes, you mark notes on frames, it fixes them, you export MP4. No AI image or video model.

## Decisions (2026-11-22, Kenneth)

| Decision | Choice |
|---|---|
| Base | Rewrite from scratch, not a fork |
| Shell | Desktop app (Electron), its own window and taskbar icon |
| Look | Ink + amber + grain, not the white + blue KAPE palette |
| Built in | Pixel KAPE mascot (poses, lip sync) + Kenneth's ElevenLabs voice |
| Presets | Short-form: 9:16 safe zone guide, FB / Reels / YouTube export presets, captions from the voice track |
| Audience | Free with its source open, under brewed-ops: anyone may change it, nobody may sell it (MIT + Commons Clause, see LICENSE). Call it "free", never "open source". The repo is public |
| Name | KapeCut |

The words are in `GLOSSARY.md`, the decisions in `docs/adr/`.

**Look**: one accent colour, amber. Before any UI work, read `docs/design/look.md`.

## How this repo is built

`docs/agents/workflow.md`: one ticket at a time, test first, two reviews. `GLOSSARY.md` and `docs/adr/` are kept current.
A new ADR takes the next number on origin/main: `git fetch` first.

## Rules

- `skills/`, `scripts/` and `examples/` are deliberate top-level folders, outside `src/`.
- Secrets (ElevenLabs key) never enter the repo: it is public. `scripts/hooks/pre-push` refuses broken types, long dashes and the names in
  `.git/private-names.txt`.
- Icons are Jiggicons (paid, licensed for KapeCut), all in `src/renderer/icons.ts`: copy in only the icons the app
  uses, never the whole set. LICENSE excludes them.
- Code ponytail-style (`ponytail:ponytail`, full): smallest change that fully solves the ticket, no abstractions or
  options nobody asked for, reuse before adding. Where it clashes with `/implement`, test-first wins: every ticket
  still starts with a failing test. Review is the two passes in the workflow; `/ponytail-review` only when a diff
  feels bloated.
- e2e: before writing or debugging an e2e test, a shot or any app launcher, read `docs/agents/e2e.md`.
- Throwaway scripts, logs and shots go in the worktree's own `.scratch/` (gitignored).

## Agent skills

In `docs/agents/`: `issue-tracker.md` (GitHub Issues via `gh`), `triage-labels.md` (the five defaults), `domain.md`
(single-context).
Making a Template from a video (`npm run template:video`, `npm run template:check`): follow `template-from-video.md` there.
