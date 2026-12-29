# 0022 The Crew carries out a save after it counts

While the user's AI works, its saves are seen being done by the Crew's cursors (#118). A save is one moment on the disk, though:
the file had one content and now has another. So what the Crew shows is always a little late, and must never pretend otherwise.

**The film first, the show after.** The new film counts at once: the page, the Timeline, playing, Export and the user's hands have it
as if there was no show. Each thing that changed is then drawn from where it was last seen, and a cursor takes it to where it already
is. A show that is cut short is just over, and what is left is the truth. So a press on the Timeline or the Stage, an edit, Undo,
an Export or another Project ends it, and another save joins it from where things are in the air.

**Only what differs.** `changes.ts` compares the film before and after. There is no other source, so no cursor can show a change that
was not made. At most six changes go by hand and three by one cursor; the rest move together, and the line for screen readers
says how many. Only the Timeline, the Stage and the Scene's own `setEdits` values are used: a Part without values, along
points, or in a Scene too slow to draw at each Frame is shown by its outline or on its clip.

**The Stage does not move by itself.** A change is shown in the picture only when that moment is on screen and stands still. Going to it
would take the playhead out of the user's hand.

**A film that plays has the computer to itself.** Play, at any speed, finishes what is being carried before the first picture is drawn, and
sends every cursor home, also the one at work. While the film plays a save counts and is in the Crew log, but nobody carries it; the one at
work is back when the film stands still. A show costs little script but has the browser draw the Timeline anew on each Frame, and on a slow
computer the film lost pictures to that: with the processor at a sixth, and other programs busy, it once showed 5 to 23 of them a second. Giving way only once
pictures are lost was considered: by then they are lost, and what one sees would depend on the computer.

**A slow computer sees the truth, not slow motion.** A show that falls a second behind the clock, its one longest stall not counted, is over at once
with everything in its place, and the next is given only a quarter of a second until one gets to its end again.

**One physics.** `motion.ts` steps cursors and what they carry together, 240 times a second, so a heavy clip pulls at the hand. The
Timeline's clips stay their own elements with a transform. With nobody at work and no show, none of this runs.

**At work between saves.** An AI may write for minutes before a save. Until then one or two cursors are at work, and only where the Run's
events (ADR 0016) say: `scenes` at the Scene in hand, or the one a change was asked about, and `code` going along the lines of the page being read or
written, when that is the one in the Code panel. With nothing heard they take turns, and with no Scene known `scenes` looks along the film. Their
words are what was heard, for seven seconds or as long as a page is being written, and after that only that it goes on. They never touch a clip as
if they changed it. Any other cursor goes home two seconds after it has come to its place: nobody stands about on the film.

**Claude tells early what it writes** (`--include-partial-messages`, `begins`): the name of the file comes seconds, for a long page minutes, before
the page. It costs no work of the AI, only small lines to read. Of them only that name is taken; the study of a video goes without.

Considered: playing the show first and the film after (it would hold back what is on the disk, and Export with it); asking the AI
to describe its changes (more calls, and it could be wrong); fixed-length moves (they cannot be taken over halfway).
