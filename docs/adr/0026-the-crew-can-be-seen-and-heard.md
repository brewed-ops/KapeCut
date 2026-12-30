# 0026 The Crew can be seen and heard

**Why.** A Replay build was calm: twelve cursors followed a marker along the film and a piece at a time came to the Stage. Beside KapeCut's own launch film, which
shows the same thing, it looked like another program. It also began late: every picture was made first, by the Scenes' own pages, which stopped the window for up
to a second at a time. And nothing of it was heard.

**A Replay build is that film's build, with the user's film in it.** `replay/replay.ts` has its beats, curves and numbers, in Frames since the key, as a pure function of the film,
of where things are in the window (`Room`) and of the Frame. Up to 72 arrows build the film; then they come together, the film spools back and bursts out over the whole window, where it plays.
It takes 9.6 s whatever the film's length. In a film of thousands of Parts some 80 clips are carried and the rest appear.

**Every arrow does something that is so.** At first most of them flew to a random place or took up a clip again that lay in its place already. Someone who looks closely must be able to follow the
build, so `replay/steps.ts` takes the film apart into steps, each with a name of its own that no other step has: a clip comes, its start and its end are drawn out, its words are typed, its Part gets its place,
size, colour and turn on the Stage, its easing, its row in the list, the lines of code about it, and `review` looks at it. An arrow flies for a step, home when there is none left for it, or to the others at the
end, and for nothing else. A small film has as many steps as a large one shows, for it is shown in more detail; one with almost nothing in it has fewer arrows.

- **From empty to finished, in the order of the film.** A Part comes to the Timeline and in a picture of its own to the Stage at the same time. No picture is shown twice, and the Stage only goes forward.
- **In the order it was made, where that is known.** `replay/history.ts` puts down what each save changed: what came and went, which times, words, colours, sizes, places and easings were given another value, which Parts got their drawing or another one
  (a long Scene is saved in steps, ADR 0022; one that was saved whole comes with all that is in it), when, and whether the AI, KapeCut's check or the user did it. A replay then shows each correction once, from the value there was to the one there is. One that was taken back is not shown, and where the last known
  value is not the film's own nothing is said. Without a history the film is told from what it is, and no correction is spoken of.
- **No arrow goes where nothing is seen.** The code, the list of Parts and the easing are those of one Scene or Part at a time, so an arrow works there only while they are its own. A row of the Timeline that is out of view gets
  none, by the live Crew's own rule (`crew/reveal.ts`, ADR 0022): its clip is just in its place, and its Part is worked on in the picture. A Replay never scrolls the Timeline. The same goes for the rows of the list of Parts and the Scenes of the Library that are scrolled out of view.
- **The history is small and stays here**: `.kapecut/film/history.json` in the Project, at most 150 saves, 600 values and 1 MB, written whole and one after the other. It is read as anybody's file: checked, and
  as good as none when it is wrong. No Export and no Template has a file of that folder. A film that is only opened gets none, and one of more than 1500 things has none. A change made while KapeCut was closed is put down without the replay saying who made it.

- **It starts at once.** The key is there with the empty window. The pictures come from the window that draws ahead (ADR 0025), in the order they are needed, while the Crew works. One that is late has a
  stand-in: the nearest that is there, else the Scene's thumbnail. A view on screen never changes its picture.
- **The film is drawn ahead meanwhile**, from its first Frame, so a heavy one plays in time right after. This changes ADR 0025, which held still during a Replay build.
- **One canvas.** What flies is drawn on the Crew's canvas (`replay/light.ts`): an arrow or a clip is a small picture made once, drawn a few times along its way when it is fast. A clip's own
  element waits, hidden, and is there as soon as it lies still. No Frame asks the page to lay out.
- **The burst moves nothing in the page.** `#stage` goes to the top layer as a popover and is scaled. Put elsewhere in the page, its Scenes would open again.

**Light, as an exception.** Ribbons, rings and shapes of light are allowed here and behind a cursor of live work, nowhere else (look.md). On a dark window they add up. On a light one that would be
white on white, so there they are the deep colour round a pale core.

**Live work stays calm.** ADR 0022 holds: nothing moves that did not happen. Its cursors have a wider ribbon and are heard; there is no other change, and no more load.

**The sounds are ours.** Those of the launch film are from a pack whose licence does not allow them in a public repo, as a file or in part. So `crew/sounds.ts` makes each one from sines
and noise when it is first needed, with the length and height that were measured in the film, and a test holds them there. No file, nothing to load, nothing to license. No boom, no sub bass.

- In a Replay build they come from the same plan as the picture, given to the sound card a tenth of a second early, and they pan with what they belong to. A soft bed rises to the burst. All of it
  is gone when the film's own sound begins.
- Live work is far quieter, without a bed, and at most six a second.
- They go to the speakers beside the film's sound, never into it, so an Export cannot hold them.
- One switch, **Crew sounds** in the Crew menu, on at first. A hidden run is never heard (`KAPECUT_HIDDEN`), unless it records them (`KAPECUT_CREW_SOUNDS=1`).

**Reduced motion.** Clips and pictures fade in where they belong. No arrows, no light, no burst; the film plays in its panel, and the sounds are soft.

**Every ending is at once**: Escape, a click, a save, an Export, a command. The window is as it was and it is silent.

Considered: making the pictures in the editor with more care (a heavy Scene stops the window however it is asked); WebGL for the light (a second context beside the Scenes', of which there are few, for
something a 2D canvas does at 60 a second); sound files made by a script (a build step and some 400 kB for what takes milliseconds to make).
