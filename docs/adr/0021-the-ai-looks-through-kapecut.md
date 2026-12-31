# 0021 KapeCut lays the film ready, draws it for the AI, and passes changes on

**Why.** A Run (ADR 0016) was one start of the program with one long text. The AI could not see its film: in Claude's sandbox on a Mac no
browser starts, and on Windows Claude has no commands at all. A user had no way to ask for a change, and one closed laptop lost the
thread (#118).

**One press, several rounds.** A Run is now all that one press of Start, Go on or Ask led to (`src/main/film/run.ts`). For the page it still has one
`started` and one end. Inside it the program is started anew for each round, never with an older session: a round reads what it needs from files, so it is
small, it works the same for Claude and Codex, and nothing is lost with a session.

1. KapeCut lays ready (`prepare.ts`): `kc-parts.js`, stills of each clip and when somebody speaks in it, and for a video to follow its cuts
   as Scenes with exact lengths (`plan.ts`). No AI does sums with cuts.
2. The film round. The AI writes the plan first, `.kapecut/plan.json`, then a Scene at a time. The Timeline shows what is still to come from that plan.
3. What the user asked for meanwhile, a round each.
4. KapeCut draws every Scene in a hidden window of its own (`src/main/film/look-window.ts`, `renderer/agent/look.ts`), and checks it: it opens and draws, it is not
   empty, words at rest stay in the picture, out of the apps' buttons and off each other, a clip and its voice are at the same second, the
   cuts are where the video has them. A Scene that draws in a slow way gets a note (ADR 0025). Then a look round: the AI gets six Frames of the film in each Scene in one picture, and the faults. **At most two such rounds** after a film, the
   second only when a fault is left. After a change KapeCut checks by itself, and starts one more round only when the change broke something.
5. What is still wrong then is told to the user in plain words.

**It sees the film as it is exported.** The pictures are made by `createPicture` (`viewer/joins.ts`), which the Export uses too: colour, effects, joins, captions and what the user laid over the film (ADR 0031). The words are still read from each Scene as it draws
alone, as only there is known who wrote what; what lies over it is laid beside them at the moments each Strip shows. What is the user's (a thing over the film, a caption, a value set by hand) is no fault by itself. Where the AI's words lie on it, the fault says whose is
whose, and that the AI moves its own. A Scene's page is open while its own Strip or a joined one is drawn, once.

**Why a window of its own.** At first the check ran in the editor's page. Reading a drawn picture back waits for the graphics card, some 300 ms for a
heavy Scene, and that wait was the editor's: 1 to 13 Frames a second for as long as the check took. Now the editor only hands over what it alone knows
(`look-job.ts`: what is saved, the hand edits, the captions, what lies over the film, the lengths of the Scenes and the sounds) and gets the faults and pictures back. The window is made for one check and
destroyed at its end, with all its memory; Stop destroys it too, so a Scene that never ends hangs nothing else. The windows still share one graphics card, which does one
thing after the other. So each Scene there draws in pieces of some 8 ms and waits for the card after each (`src/preload/look.ts`, which the window that draws ahead of Play has too, ADR 0025): the same calls, so the same picture, and
the editor's Frames come in between. That costs the check about an eighth more time. Which Scene it is at goes to the editor as
`agent:look` (its file, its number, how many).

**On disk**, in `.kapecut/film/`: `run.json` (what is next, and the faults), `asks.json` (every request and its answer), and what is laid ready.
So Go on works after a crash or a dead battery: it begins at the step that was not done. `step` is how far the whole film is: `film`, `look`, `done`, or `left`
when the user closed "not finished yet" and wants it as it is. `changed` says that a small change was made and not looked at yet. A film past `film` is never made again,
only looked at. A look the page could not do leaves the step where it is, and the film is not called ready. The faults are those of the last look that was done, so what a change
broke is still known after a stop. While a film has no Scenes, Start takes away the plan of an earlier video. The folder is KapeCut's own: the AI writes `hand.json` there and nothing else.

**A request is data.** It goes to the AI as a JSON string at the end of its standard input, after our instructions (`change.md`). It is on no command line.
It waits in `asks.json` until its round, and waits again when that round did not get done.

**A hand edit wins** (ADR 0015). What a film or look round takes of the user's own values KapeCut puts back by itself, as nobody asked for it. It puts back only what that
round took: what was changed before it may be what the user asked for, and stays theirs to decide in the line over the Lanes. A request that turns the captions on or off is written in the brief. When the
request is about such a value, the AI writes the new one in `hand.json` and KapeCut makes the change, only for values the user had set, as one
step for Undo.

**How long it thinks.** The first Scene of a real run came after 3:43, of which 2:22 was one block of thought about the whole film. The instructions now ask for
one line per Scene and then the first page, and Claude's effort is `medium` for a film and `low` for a change, in the environment
(`CLAUDE_CODE_EFFORT_LEVEL`), as an older version passes over a name it does not know there but stops at a flag. Codex gets `low` for a change.

**Known limits.** Words drawn on a second canvas, or behind a mask, are not checked. Words over a picture that has see-through parts count as covered by it. Where words lie is read before an effect moves the picture (a zoom, a frame), and not at all during a join: what
only those put on each other is seen in the pictures. Something of the user over more than half of the picture is there to hide it, and is no fault. The
two look rounds cost time and tokens on every film, also on one without a fault: a fault no rule knows is only seen by looking.

Considered: having those Scenes draw on the processor (`willReadFrequently`): one with WebGL then took five times as long, and its pictures were not the same.
Considered: check-scenes.mjs started by KapeCut (it needs Chrome or Edge on the user's computer, and Playwright for stills); a server the AI
calls for a still (a second way in for programs, and one more thing that can be refused); one long session that is resumed (it carries all of the
film's text into each small change, and is gone with the program's own history).
