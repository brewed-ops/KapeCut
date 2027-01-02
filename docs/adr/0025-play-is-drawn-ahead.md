# 0025 Play shows a film that was drawn ahead

**Why.** A Scene is a program that draws each Frame when it is asked (ADR 0001). One that needs 100 or 400 ms for a picture played at 2 to 12 pictures a
second, and no computer the user has makes that 30. Export does not care, Play does. A film is made by an AI, so nobody can promise that it is light.

**The way.** A hidden window (`src/main/ahead-window.ts`, page `renderer/viewer/ahead-page.ts`), a process of its own as the check's (ADR 0021), draws each
Frame of a heavy Scene as a small JPEG, about 432 x 768 px. The editor keeps them in memory and Play shows them on the canvas that joins already use. Paused, it is always the Scene itself,
at full quality, in the task that stops. `renderer/viewer/ahead.ts` decides what is drawn next: what is played next first, then the rest of the film.

- **Only for heavy Scenes.** The window first draws a Scene at two moments at full size. Under half a Frame's time it is light: it has no pictures and plays by itself, as before.
- **Until all is drawn** Play shows the pictures there are, and where there is none the Scene draws itself, as before. With one on its way the last picture stands, a quarter of a second at most, and never into another Scene (below).
- **While it plays, what is still missing is drawn small**, about 288 x 512 px (but for a Scene with a clip), in two thirds of the time, and drawn again as it should be once the film stands still. A film nobody drew before is so nearly in time.
- **A Scene nobody knows yet plays by itself, one Frame after the other**, until the window says what it is. If one takes the graphics card more than 60 ms it waits for its pictures. Before, Play pressed at the moment a film
  opened could send the card a few heavy Frames at once; the window never got its turn, and the whole film played at 4 pictures a second.
  A heavy Scene that is saved is taken for heavy still, so its pictures come at once; it is asked about again once the film stands still.
- **At rest there is nothing**: no window, no timer. The pictures take 200 MB at most, some 3 minutes of film; past that those farthest from the playhead go.

**The film moves, whatever the pictures do** (0.2.5). On one computer Play stood still while its clock ran. Play waited for pictures in three ways that had no end: one that took longer to read than three Frames last (50 ms at 60 fps)
was thrown away before it was there, and so was each one after it; a window that was slow or silent was waited for a second, again and again; and a Scene whose picture comes after its `renderAt` returned never reached the Stage, as a newer Frame had been asked for by then. Now:

- **Waiting ends.** After 250 ms without another picture the Scene draws itself, and goes on so, one Frame after the other, half a second at most for each. Pictures are waited for again once three were in time, one soon after the other.
- **At a cut nothing is waited for.** Without a picture of the new Scene that is ready, the Scene draws its first Frame itself. The pictures after a cut are read before it, so where drawing ahead works there is one.
- **Reading begins as early as it takes here**, 0.6 s before at most, six at once at most: more would only wait for each other. One that is late still shows, if it is newer than what stands there and not older than a third of a second.
- **A late draw of a Scene counts in Play** unless a newer one is on the Stage. Paused, only the newest does, as before.

**A long film with captions plays too** (0.2.7). On a computer where nothing was full the picture stood still for seconds. Measured on films of 20 s and of 5 minutes, clips and Designs of 1080 and 2160 across, with captions and without: a 4K clip was
not what made it so. Four things were, and each is what it is now because of the numbers in #156:

- **The page does no more for a Frame in a long film than in a short one.** The styles ask in many places what an element holds (`:has`), so one that came, went or got the attribute it had already made the browser work out some 12,000 elements
  anew for each Frame. What is written for each Frame now goes through `write` and `hide` in `dom.ts`, which do nothing when nothing is different. What a Scene is given, its captions too, is made into a text once for each change, not for each picture.
- **Drawing ahead goes on, never back, while the film plays.** Where it began was worked out anew from what a picture takes, so after one slow picture each next one lay before the last. In a clip that is a start from a keyframe each time, and every
  picture was as slow as the first. Now it goes on from the last one it asked for, and a jump does not count as what a picture takes.
- **A Scene with a clip keeps its page when Play begins.** The smaller pictures need another page, whose clip starts anew, up to 2.6 s without a picture. Reading the clip takes as long for both, so it stays at the usual size.
- **A picture drawn ahead stays small on the Stage**, and the browser makes it as large as the window. Before, it was stretched to the size of the film first, which without a graphics card left 2 pictures a second of 28.

**No picture is old, by how it is found.** A picture is kept under all it was drawn from: the file, a number that is another one each time its page loads, the Scene time, and in one text the hand edits
(those being dragged too), the captions and the ground behind the page. Play works that out anew for each Frame. So nothing has to be thrown away in time, and nothing can be forgotten:

| What changes | What happens |
|---|---|
| a save of the Scene, by the user or the AI, of a file it shares, of the Style | its page loads again: another number |
| a hand edit, a drag, Undo, a word or the look of the captions, captions off | another text |
| order, trim, speed, hold, off, a join, fps | the same pictures, asked for at other moments; a join is made of two as it plays |
| another Project | the page starts anew, and the window goes |

**Kept on disk, for the next time** (`src/main/ahead-kept.ts`, reversed: at first nothing was). A film that has not changed plays from the pictures of the last time, and no window opens. What spoke against it was a picture
older than the film. Dates cannot rule that out, so none is looked at: a record holds the SHA-256 of **what each file held as the Scene got it**, and is used only while all of them hold the same now.

| In the key | How it is known |
|---|---|
| each file the Scene got: itself, scripts, modules, pictures, clips, fonts, the Style, one that was not there | each page in that window opens under an address of its own, `/page-<n>/project/...`, and all it loads by a relative one has that too: modules, what a stylesheet names, a worker, a clip. So each request says whose it is; one by an address from the root counts for every page that is open (`src/main/ahead-seen.ts`). The browser itself tells nothing of files with KapeCut's kind of address. The sum is of the very bytes the page was given; of a clip, which is read in parts, of the file, if that did not change meanwhile |
| hand edits, captions, the ground | in one text, as above |
| KapeCut | the sum of all its pages and `kc-parts.js`, the version of Electron, the processor, light or dark, the size of the Design and of the picture, fps |

A file that held two things while a Scene drew, or that cannot be read: nothing of that Scene is kept. All of it is checked again each time the film opens or a page loads again, before a picture is used.

- It is in KapeCut's own data folder (`drawn-ahead`), never in the Project, and takes 500 MB at most for all films, never the last 2 GB of a disk. A film of 20 s takes about 25 MB.
- It cleans itself 10 s after KapeCut opens and each time the window goes: what was not used for 30 days (so also what is left of a film that is gone), all but the last three records of a Scene, then the one used longest ago.
- A record is only ever added to, and each picture has its own sum. One cut off or broken is good up to there, and goes on from there; anything else that goes wrong costs the time to draw.

**Not in the way.** All windows share one graphics card. The window draws a picture in pieces and waits for the card after each: 8 ms while the AI works or the user just pressed something, 24 ms while a light Scene plays
by itself with a second in reserve, whole when nothing else goes on or the Stage shows pictures: each one more is there before a heavier Scene comes. It holds still during an Export, the AI's check and while the editor loads. During a Replay build it goes on at 8 ms, and draws that one's pictures too (ADR 0026), which are not kept on disk.

**A Scene should be light all the same.** Heavy ones cost the Export and the check too. Nearly always it is one of two things: `ctx.filter` for each letter or stroke, which costs a layer for every call, and
`imageSmoothingQuality = 'high'` on a picture made larger. Both have a twin that looks the same at a tenth. The Templates use those now, `SKILL.md` says how, and the check
counts them and writes a note for the AI ("Heavy to play"). It counts and does not measure: a time would be another on every computer, and in a window that draws in pieces.

**Known limits.** The very first Play of a film, or of a Scene that was just saved, is as smooth as the graphics card makes it: where a small picture takes longer than a Frame lasts, and there was no time to get ahead, it plays at
what the card gives (15 to 25 pictures a second in the heaviest Scene of the film this was measured on). In Play a heavy Scene is a little softer than at rest, and the first time a little more. A font of the computer that a Scene names
without a file is in no key: installed or removed while KapeCut is closed, Play shows the one before until something else changes. A Project folder that was moved or renamed is drawn anew.

Considered: a second, small page of the Scene in the editor (it blocks the editor while it draws, and a heavy Scene is not in time at a small size either); a video file made of the film (its colours shift, and one change makes
all of it anew); two windows at once (one card does the work of both: 34 instead of 39 ms a picture on average, and twice the memory); pictures kept by the dates
of the files (a copy, an unpacked folder or a clock put back has any date); the whole Project folder in one key (one saved Scene would cost all of them); larger pictures (half the
size of the film took 36 s instead of 22 for the same film, and in motion looks the same).
Considered: small copies of large clips, for Play only. They were built and measured, and are not needed: with the four things above a 4K clip plays without them, also where the processor decodes it. They would cost about 50 MB and, on a fast computer, a minute or two of work for a clip of 5 minutes, and room, cleaning up and words in the app.
