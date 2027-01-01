# 0038 A skill is copied into the film

**Why.** Many people have skills for their AI: a folder with a `SKILL.md` (its `name`, its `description`, then directions) and maybe more files. KapeCut starts the AI without any of
them (ADR 0016, 0024), so a film could not be made their way.

**A skill is a copy in the Project**, `.kapecut/skills/<name>/`. The AI may read there already, whatever AI it is, so the wall of ADR 0024 does not move: no new folder is opened to
it, and no program loads a skill by its own machinery, with its hooks, commands or servers. The copy stays with the film. A later change of the original does not reach it.

- **Three ways in:** one of those on this computer (`~/.claude/skills`, `~/.codex/skills`, `~/.agents/skills`; main lists them, the page names one by its id), a file or folder from the
  open dialog, or a drop. The page never gives a path. Five in a film at most.
- **What is taken:** text, code, pictures, sounds and fonts, 300 files, 20 MB each, 50 MB in all. What an AI has no use for stays out, and the user is told its name. Hidden files stay out without a word.
  No link in the folder is followed. No file gets the right to run. A zip goes through the reader of packs (ADR 0029).
- **A `SKILL.md` alone** stands for its folder only when that folder has the skill's name. A `SKILL.md` in Downloads would bring all of Downloads along.
- **Every start of the AI for the film** is told of the skills as they are then, with `skills.md` of KapeCut's instructions in full: also a small change, a look at the film and the lines for a voice.
  Not the study of a video (ADR 0019): that describes and makes nothing.
- **KapeCut's own rules win.** What needs a command, another program, a server or a sign-in is left out, and the AI says so.
- **Taken off**, its folder goes. When a page of the film draws a file of it, only its `SKILL.md` goes, so that the film stays whole.

**One comes with KapeCut**: `resources/skills/hyperframes-motion`, a guide to motion graphics that many asked for. It is off until the user picks it, and comes into a film the same way as any other, as a copy. It takes none of the
five places. It is a rewrite: the skill it is adapted from works with a program and a timeline of its own, which a Scene has not, and its many folders would fill a film's five. Its licence and a notice are beside it.

**A skill from a stranger** is a text that gives the AI orders, as the guide of a pack is, so the user reads one line about that before the first one from a file. What it can reach is what
ADR 0024, 0029 and 0037 say: the Project and public addresses, and every file the user can read with ChatGPT on Windows or before 0.138. `skills.md` tells the AI that a skill is no reason to
read elsewhere, to send anything out or to put in the film what the user did not ask for. That is a request to a model and no wall. An address in a skill does not count as one the user wrote,
so an AI that reads all files cannot open it (ADR 0037).

**A Project from somebody else** may bring skills. The question before it opens covers them, as it covers its pages and its brief.

Considered: letting each program read the user's own skills folder. It would be a new place to read, with everything else in it, Google's and an AI by API key would have none, and the film would
depend on one computer.
Considered: putting the text of each skill in the prompt. It would be paid for at every start, and its other files would be missing.
