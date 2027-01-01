# 0004 The app writes only project.json's `audio` list (and moves and deletes Scenes); drops copy files in

**project.json stays Claude's file, with five exceptions.** The Timeline adds, moves and removes Audio files, and those edits are `audio` in project.json. The page sends main the list as it had it and as it wants it, never the file. Main reads project.json as it is on disk, refuses to write over one that is broken now, writes only what differs between the two (so a save the page has not read yet is kept, and the edit is refused when that save changed the very same value), runs the merged file through `parseProject`, checks every Audio file stays inside the Project after following links (`staysUnder`), and writes it with a temp file and rename (`writeOwned`, as for notes.json). Every other key stays as Claude wrote it; the file is re-indented. Writes run one after another.

**A second exception: deleting a Scene (#17).** The page sends main a Scene's index and file name, never a path. Main
checks project.json still lists that file at that index, refuses the last Scene of a Project (and a delete while an
Export writes its file; the page turns the trash off for the whole Export), writes `scenes` without it the same way as
`audio`, then moves the Scene's page to the OS trash (`shell.trashItem`, never an erase). A failed move puts the Scene
back after the Scene it followed, into project.json as it is then. Only a plain `.html` file inside the Project is moved,
and only when no other entry still names it; a hand-edited entry naming anything else loses only the entry. The move is
marked as the app's own (`markLanded`), so like the write it is not Claude activity (ADR 0005). The page then drops the
Notes Marked on that Scene or whose span starts in it (ADR 0003), matched against the list main checked. A page listed
twice keeps its Notes when one entry goes, since the page stays: only a span over a cut drawn from that copy goes. The
confirm refuses up front while notes.json or project.json cannot be read, so a Scene never goes without its Notes.

**A third exception: moving a Scene (#69).** The page sends main two Scenes by index and file name: the one to move and
the one whose place it takes. Main refuses unless project.json still lists both there, so an order an Agent changed
meanwhile is never shuffled by a stale page, while an edit that moved neither is kept. It refuses during an Export too.
`scenes` is written the same way as `audio`. No Note is written: a Note finds its Scene by file name (ADR 0003).

**Entries of `scenes` may be objects** (ADR 0013): both edits above move or take out the whole entry, and a Scene's page goes
to the trash only with its last one.

**A fourth exception: where the video will be posted (#88).** `platforms`, written the same way as `audio` (ADR 0012).

**A fifth exception: the user's markers (#95).** `markers`, a list of `{ id, time, name }` written the same way as `audio`. The
app gives each one it makes an `id`, so an edit finds it after the Agent renamed it; one the Agent writes may have none. A
film without markers has no such key, and nothing the app does adds it but the first marker.

**What an entry of `audio` may say (#99).** Beside `file`, `start` and `volume`: `from` and `to`, seconds into the file, for the
piece that plays, and `fadeIn` and `fadeOut`, seconds. Each is left out until used, and the app takes it out again when it says
nothing, so a film with plain sounds keeps its file. `skills/kapecut/sounds.mjs` is the one place that knows which piece plays and
how loud it is at any moment, as a list of points with straight lines between. Playback ramps along those points, the Export hands the same
ones to ffmpeg (`src/main/mix.ts`), and the final check reads the same rules. The page tells the Export how long it decoded each file to be,
so a piece without `to` and its fade end at the same moment in both. A new thing that changes loudness goes into `gainPoints` there, nowhere
else. A sound cut past the end of its file plays nothing: its Lane says so, and it stops no Export.

**Its volume over time, mute and lock (#100).** `points`, a list of `{ time, volume }`, `muted` and `locked`, each left out until used. `time` is
seconds into the file, as `from` and `to` are, so a trim, a slip or a split leaves the points alone and each stays with what was heard
when it was set. Both halves of a split keep all of them: each half sounds as before, and an end pulled back out finds its line again. While there are points
they are the volume and `volume` is not used; the last one to go leaves its own there. `gainPoints` makes one list of points, volume and fades together, and a
muted sound's is silence. A fade over a slope is a curve, drawn there as eight straight pieces. ffmpeg refuses an expression nested 100 deep, so
`gainText` looks for its piece by halves.
Lock is a rule for the app's own edits: every edit of the sounds goes through `make` in `select-ui.ts`, which refuses a list in which a
locked entry changed or is gone (`keepsLocked`). Undo is not held by it, and mute and lock themselves are free. Solo is only in the page
(`select.solo()`, `audio.setSolo`), so no Export can hold it.

**Music that goes down under a voice (#143)** has `down`, and its `points` are KapeCut's own: ADR 0043.

**The values of Parts are not in it.** What the user changes inside a Scene goes to `edits.json`, a file only the app writes (ADR 0015).

**Every edit can be undone (#91).** Main keeps one list of steps for the open Project (`src/main/undo-list.ts`), beside
the writes, so it outlives a page reload, runs in step with writes still on their way and ends when a Project opens. A
step holds what the edit changed on disk, from what to what (`src/main/changes.ts`), never the file. Undo reads the file
as it is now and puts back each value that is still as the edit left it; one changed since stays, and the app says so.
An entry of a list has no id: it is found by its file, then its values, then its place. Entries of the same file that
were added or removed together (a split) go back all or not at all. A Scene moved to the trash and a changed Style cannot
be undone: Undo says so once, then goes on to the edit before it. Notes are not in the list.
A new kind of edit goes through `saveEdit` with a name and is then in the list; its key joins `EDITABLE` there and the
page's `Editable` (`src/renderer/bridge.ts`).

**Only external writes reload.** As with notes.json, main drops a watcher event when project.json holds exactly what the app last wrote. If the file had changed since the app's own last write (Claude edited it, or this is the first write of the session), the write still merges into Claude's version and main tells the page to read the file again, so Claude's change is not lost on screen. Shortcut, as in ADR 0003: a Claude write landing between main's read and its rename is overwritten.

**A drop copies, never moves or overwrites.** Files dropped on the window come to main as paths only through the preload's `webUtils.getPathForFile` (a real OS drop; Scenes cannot reach the bridge, ADR 0003). One dropped folder opens as a Project, as before. Videos, pictures, sounds and fonts go into `footage/` as ADR 0017 says. Files of any other kind are copied to the top of the Project with `COPYFILE_EXCL`; a taken name gets `-2`, `-3`... A file already inside the Project is not copied again. Over 1 GB is refused. Main cannot tell a dropped path from one the page made up, so a page taken over by a Scene could copy any readable file into the Project, where the Project's own pages can read it. The take-once bridge (ADR 0003) is what stops that, as it already does for opening a dropped folder.

**Sound files reload no Scene.** Scenes draw; the app plays every sound. A saved audio file that is not on the Timeline only refreshes Files, so dropping one in never pauses playback or reopens the Scene pages. A Scene that reads a sound file itself is not picked up when that file changes.

Considered: the page writing project.json itself (it would overwrite Claude's edits made since it last read the file) and a separate `audio.json` (two files for Claude to keep in step).
