# 0025 Play shows a film that was drawn ahead

**Why.** A Scene is a program that draws each Frame when it is asked (ADR 0001). One that needs 100 or 400 ms for a picture played at 2 to 12 pictures a
second, and no computer the user has makes that 30. Export does not care, Play does. A film is made by an AI, so nobody can promise that it is light.

**The way.** A hidden window (`src/main/ahead-window.ts`, page `renderer/viewer/ahead-page.ts`), a process of its own as the check's (ADR 0021), draws each
Frame of a heavy Scene as a small JPEG, about 432 x 768 px. The editor keeps them in memory and Play shows them on the canvas that joins already use. Paused, it is always the Scene itself,
at full quality, in the task that stops. `renderer/viewer/ahead.ts` decides what is drawn next: what is played next first, then the rest of the film.

- **Only for heavy Scenes.** The window first draws a Scene at two moments at full size. Under half a Frame's time it is light: it has no pictures and plays by itself, as before.
- **Until all is drawn** Play shows the pictures there are, and where there is none the Scene draws itself, as before. With one on its way the last picture stands, a second at most.
- **At rest there is nothing**: no window, no timer. The pictures take 200 MB at most, some 3 minutes of film; past that those farthest from the playhead go. Nothing is on disk.

**No picture is old, by how it is found.** A picture is kept under all it was drawn from: the file, a number that is another one each time its page loads, the Scene time, and in one text the hand edits
(those being dragged too), the captions and the ground behind the page. Play works that out anew for each Frame. So nothing has to be thrown away in time, and nothing can be forgotten:

| What changes | What happens |
|---|---|
| a save of the Scene, by the user or the AI, of a file it shares, of the Style | its page loads again: another number |
| a hand edit, a drag, Undo, a word or the look of the captions, captions off | another text |
| order, trim, speed, hold, off, a join, fps | the same pictures, asked for at other moments; a join is made of two as it plays |
| another Project | the page starts anew, and the window goes |

**Not in the way.** All windows share one graphics card. The window draws a picture in pieces and waits for the card after each: 8 ms while the AI works or the user just pressed something, 24 ms while the film plays
with a second in reserve, whole when nothing else goes on or Play is about to run out. It holds still during an Export, the AI's check and while the editor loads. During a Replay build it goes on at 8 ms, and draws that one's pictures too (ADR 0026).

**A Scene should be light all the same.** Heavy ones cost the Export and the check too. Nearly always it is one of two things: `ctx.filter` for each letter or stroke, which costs a layer for every call, and
`imageSmoothingQuality = 'high'` on a picture made larger. Both have a twin that looks the same at a tenth. The Templates use those now, `SKILL.md` says how, and the check
counts them and writes a note for the AI ("Heavy to play"). It counts and does not measure: a time would be another on every computer, and in a window that draws in pieces.

**Known limits.** The first Play right after opening is smooth only as far as the pictures are; a film of 20 s that is heavy throughout takes about as long to draw. In Play a heavy Scene is a little softer than at rest.

Considered: a second, small page of the Scene in the editor (it blocks the editor while it draws, and a heavy Scene is not in time at a small size either); a video file made of the film (its colours shift, and one change makes
all of it anew); the pictures on disk (the first Play after opening again would be smooth, but then a picture could be older than the film, and somebody has to clean up); larger pictures (half the
size of the film took 36 s instead of 22 for the same film, and in motion looks the same).
