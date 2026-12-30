# 0022 The Crew carries out a save after it counts

While the user's AI works, its saves are seen being done by the Crew's cursors (#118). A save is one moment on the disk, though:
the file had one content and now has another. So what the Crew shows is always a little late, and must never pretend otherwise.

**The film first, the show after.** The new film counts at once: the page, the Timeline, playing, Export and the user's hands have it
as if there was no show. Each thing that changed is then drawn from where it was last seen, and a cursor takes it to where it already
is. A show that is cut short is just over, and what is left is the truth. So an edit that is saved, Undo, an Export or another Project ends it,
and another save joins it from where things are in the air. **A press on the Timeline or the Stage does not end it**: it used to, and one look at a clip
stopped the whole building. Now it stops the playhead being led, and drops only what is carried where that hand is. The other cursors work on.

**Only what differs.** `changes.ts` compares the film before and after. There is no other source, so no cursor can show a change that
was not made. Only the Timeline, the Stage and the Scene's own `setEdits` values are used: a Part without values, along
points, or in a Scene too slow to draw at each Frame is shown by its outline or on its clip.

**Many hands.** Every kind of thing that changed has its own cursor out, at once: on the Timeline up to three of the layout and type members, two of the
camera and light ones, and one of each on the Stage. Their moves overlap. At most 48 changes go by hand; the line for screen readers names six and says
how many more there were. It was six changes and three to a cursor, so a Scene of 19 Parts came in as one block beside one arrow, and a rich film looked like
less work than a poor one. More to carry takes a little longer, each hand going faster, and the next save is never kept waiting: it joins.

**A long Scene is saved in steps.** One page of 19 Parts took the AI three minutes to write, and until it was saved nothing was there to show. No show can make up for
that, so the work itself is in steps (`skills/kapecut/SKILL.md`): the first save has every Part with its time and place, over a simple ground and with its
words, and each next one brings the drawing of a few. Every save plays. `page-parts.ts` compares the drawings by the Part they belong to, so a save that changes no value still
says which Parts were drawn, and a frame is pulled open over each.

**Hands work only where one can see them.** A film of many Parts has more rows than the Timeline is high, and the arrows of the rows below piled up on its lower edge.
Now the hands do the rows in view first, then the Timeline scrolls once to those that wait (`reveal.ts`), and stays there for 2.5 seconds at least. On the way through a new Scene
it does not scroll: a clip out of view is just in its place, and its Part is worked on in the picture. Where the user has scrolled the Timeline, it stays.

**It can be turned off.** Steps cost some of the user's time and AI plan, so "Build the film live" in Settings > General says whether they are asked for. Off, no prompt
names them: the film prompt and the ones the user copies ask for each Scene whole and saved once, and SKILL.md has steps only for a prompt that asks. So nothing is spent on
them, rather than only hidden. What is true still shows: the words on what the AI does stay, and an arrow still shows a save when it lands. That is Live cursors, a switch of its
own. A Scene that was cut short is finished either way. A prompt reads the switch when it is made, so a Run that goes on is not changed.

**The Stage goes along with the work, until the user takes over.** This was the other way round: a change was shown in the picture only when
that moment was on screen, as going there would take the playhead out of the user's hand. In use that hid the work. The AI wrote the fourth
Scene while the Stage stood on the first, and the user saw cursors moving but not what was made. So while a Run goes on, the Stage, the Code
panel and the playhead go to the Scene in hand, and when a Scene lands the playhead goes through it (`tour.ts`) while the cursors place its
Parts, each at a moment at which it shows. What was right about the old rule is kept as the way out: a press, a scroll, a key or an edit in the
editor is the user's hand, and from then on nothing moves the playhead or the Code panel. "Follow your AI" under the picture starts it
again. It is off with Live cursors off, and a save made with no Run going moves the playhead as little as before.

**A film that plays has the computer to itself.** Play, at any speed, finishes what is being carried before the first picture is drawn, and
sends every cursor home, also the one at work. While the film plays a save counts and is in the Crew log, but nobody carries it; the one at
work is back when the film stands still. A show costs little script but has the browser draw the Timeline anew on each Frame, and on a slow
computer the film lost pictures to that: with the processor at a sixth, and other programs busy, it once showed 5 to 23 of them a second. Giving way only once
pictures are lost was considered: by then they are lost, and what one sees would depend on the computer.

**A slow computer sees the truth, not slow motion.** A show that falls a second behind the clock, its one longest stall not counted, is over at once
with everything in its place, and the next is given only a quarter of a second until one gets to its end again.

**A heavy Scene is drawn seldom.** A picture of some Scenes keeps the graphics card busy for a fifth of a second or more, and no Frame of the editor
comes through meanwhile. The way through such a Scene is shown at fewer moments: after each one it rests four times as long as that one took, script and
card together. A Scene that is saved is drawn once, for the Frame the Stage shows; when the AI says it saves a page, the Stage goes there a moment
later, not to the old picture first.

**One physics.** `motion.ts` steps cursors and what they carry together, 240 times a second, so a heavy clip pulls at the hand. The
Timeline's clips stay their own elements with a transform. With nobody at work and no show, none of this runs.

**At work between saves.** An AI may write for minutes before a save. Until then one cursor is where the Run's events (ADR 0016) say the work
is: `scenes` at the Scene in hand, or the one a change was asked about, `code` at the last letter of the page being written, `review` at the Scene KapeCut
checks. Between two events it rests where the last real work was and says what is true, in the words of the Crew log: "thinking, 40 s", "running a command" (ADR 0027). It used to look along
the film, go along the lines of code and take turns with a second cursor while nothing was heard. That was movement without news, and people read it as
work on things nobody touched, so it is gone. Any other cursor goes home two seconds after it has come to its place: nobody stands
about on the film.

**Claude tells what it writes while it writes it** (`--include-partial-messages`). First comes the file's name (`begins`), then the text, letter by letter.
KapeCut shows that text in the Code panel. It costs no work of the AI, only small lines to read. The text is an aside of the Run (`types`), not one of its
events: it goes to the page in batches, at most 400,000 letters a page, only for a Scene's page, is shown as plain text and never run, and is
never in the log. When the file is saved, the file is what counts.

**Its Parts are on the Timeline while it is typed.** As soon as an entry of the Parts list is whole in that text, the cursor of its kind takes its clip from the last letter
to its place. `page-parts.ts` reads the list as data, plain numbers and words only, and leaves out what it cannot read; it never runs the page. Such a clip is dashed: it is not
saved, no part of the film, and cannot be played, picked or edited. The save takes its place, where it stands, and a Run that ends without one takes it away. While the drawing
of a Part is typed, its cursor is at that Part. The first save of a film opens the window anew; the picture of before stays until the film is there, so nothing blinks.

ChatGPT says nothing before the file is there. Its page is written out in under two
seconds once it is saved, which is a way of showing it, not the time it took. The study of a video goes without both.

**The check is seen.** While KapeCut looks the film over, the Strip of the Scene it is at is lit, and the bar says "Checking Scene 3 of 6". The check runs
in a window of its own (ADR 0021) and says so as a Scene's turn comes, so the number cannot run ahead of the work.

**It is heard** (ADR 0026): something taken hold of, something set down, a letter, a flight. Only what a cursor truly does, quietly, at most six sounds a second. "Crew sounds" in the Crew menu turns it off.

Considered: playing the show first and the film after (it would hold back what is on the disk, and Export with it); asking the AI
to describe its changes (more calls, and it could be wrong); fixed-length moves (they cannot be taken over halfway).
