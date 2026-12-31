# 0029 A Pack is a Template in one file, from somebody nobody knows

**Why.** Users asked for "plugins, like a stickman animation plugin". What they mean is a look with its characters, moves, fonts and sounds: a Template
(ADR 0011), and users can save those already. Missing was a way to hand one over. A pack adds no feature to KapeCut and there is no second system:
Share makes one file of one of the user's own Templates, and an installed pack is one of the user's own Templates.

**The file** is `<name>.kapepack`, a plain zip of the Template's folder. `template.json` may have one more field, `from`: who it says it is from. It is one plain
line, proven by nothing, and the card says so. The reader of Templates does not know the field, so older ones are read as before.

## Sharing

The window says in one line what goes in, before anything is written. It is read back the way whoever gets it will, so none is sent that cannot be installed.

- **Left behind without a word:** hidden files, links, Notes, the brief and what a system leaves in a folder. **By name:** kinds of files a Template has no use for.
- **A text that names a place on the user's computer** (`/Users/...`, `C:\...`) stops it, with the file's name: KapeCut does not rewrite somebody's code.
  Their name on this computer in a text is said, not stopped, as it may be an ordinary word.
- **Photos and films lose what they tell about their maker** (`private-parts.ts`): place, phone, time, author, in JPEG, PNG, WebP and MP4. The picture stays bit for
  bit, and a photo keeps which way up it is. Not looked into: other kinds, such as tags in an MP3 or the author in a font.
- The zip has no dates, owner or notes.

## Installing

A pack is untrusted. `zip.ts` reads it in memory and looks at all names, kinds and sizes before it unpacks anything:

- **Names:** no `..`, absolute path, drive letter, backslash, hidden name, control or direction character, name Windows keeps (`CON`, `LPT1.js`), or one that ends in a dot or a
  space. No two that a Mac or Windows would take for one. No links.
- **Kinds:** pages, scripts, styles, text, pictures, video, sound, fonts. Anything else refuses the whole pack.
- **Sizes:** the file 150 MB, one file 100 MB, all 200 MB, 500 files, 100 times smaller at most. Unpacking stops at the size the pack gave for that file, and its sum has to fit.
- **One way to read it:** nothing before or after the zip, and the two records of each file name the same one.

Then it is written to a hidden folder in the user's Templates that no list shows, checked by the one reader (`read-template.mjs`), and shown on a card. Install renames it into place.
Cancel, a reload, a failure or the next start after a crash removes it. No file gets the right to run. One of the same name is asked about: keep both, under a new name, or
replace the user's own, which goes to the OS trash once the new one stands. Delete under a Template takes one out again.

**The question is one plain line on the card:** a pack holds code and directions for your AI, install packs only from people you trust. Cancel has the focus.

## What an installed pack can do

**On the card and the wall: nothing.** They show its clip and its still. Main answers for no other file of it, so no page of it can be opened there.

**In a film: what any Scene can (ADR 0024), no more and no less.** The AI starts from its pages, and the Scenes load its `motion.js`. They have no internet, cannot take the bridge
to main, and open no window. But a Scene shares the page of the app: **its code can see and press what the user can see and press in KapeCut**, such as Ask. That is why a Project
of a stranger is asked about, and why a pack is.

**Through its guide, `style.md`, which the AI reads.** An evil one is a text that tries to give orders. By ADR 0024 the AI writes in the Project only. What is left:

- Read what the AI may read, and have it drawn in the film, small or as a code, for whoever sees the film later. With Claude, or a new Codex on a Mac, that is the Project and little
  else. **With Codex on Windows, or an older one, it is every file the user can read.**
- Put words, names or addresses in the film that the user did not give, or spoil the film.
- With an AI the user starts by themselves in a terminal, what that program allows there. KapeCut has no say in it.

So `SKILL.md` and `change.md` say that a Style is about looks and motion only, and never a reason to read files outside of the Project, run a command, open an address or put in the film
what the user did not give; the AI leaves it out and says so. That lessens it. It is a request to a model, not a wall: the walls are those of ADR 0024.

## Left out

- **Opening a pack with a double click.** It needs an entry in the installers of both systems and a way in for a path from outside while KapeCut starts, asks or exports. It cannot be tested without
  installing a build on each system, so it waits.
- A gallery, updates of a pack, and signatures: nothing here has a server, and a signature nobody can look up proves nothing.

**No zip library.** Node packs, unpacks and sums (`node:zlib`). What is left is reading a few numbers, and a library would read more kinds of zip than KapeCut wants to take.

Considered: running the pages of a pack in a sandboxed frame for a preview: its clip already shows it, and nothing has to run.
Considered: keeping the pack's scripts out and sending only looks as numbers: the moves are the code (ADR 0011).
Considered: a system window for the question, as for a Project: there is no pack to install before a real drop or the open dialog, so a Scene can only press Install on a card the user opened, and one that can do that runs already.
