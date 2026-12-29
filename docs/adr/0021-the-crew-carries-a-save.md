# 0021 The Crew carries out a save after it counts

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

**One physics.** `motion.ts` steps cursors and what they carry together, 240 times a second, so a heavy clip pulls at the hand. The
Timeline's clips stay their own elements with a transform. With nobody at work and no show, none of this runs.

**At work between saves.** An AI may write for minutes before a save. Until then one cursor stays at the Scene that the Run's
events name (ADR 0016), says what was heard for seven seconds and after that only that it goes on. With no Scene known it looks along
the film. It never touches a clip as if it changed it.

Considered: playing the show first and the film after (it would hold back what is on the disk, and Export with it); asking the AI
to describe its changes (more calls, and it could be wrong); fixed-length moves (they cannot be taken over halfway).
