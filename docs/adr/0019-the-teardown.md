# 0019 The teardown: KapeCut measures, the Agent describes, KapeCut checks

To make a film that moves like the video to follow (#110), an Agent has to know what happens in it and exactly when. An Agent that looks at a video
makes times up; a program that measures one cannot say what it sees. So each does its own part (#117), and what comes out is one file:

```
.kapecut/follow/
  video.mp4       the video (ADR 0018)
  measured.json   every number, for KapeCut itself: a study cut short does not measure again
  teardown.json   the moments described so far, for the Agent that makes the film
```

`teardown.json`: `version` 1, `key` (which video), `video` (seconds, width, height, fps, sound), `cuts` (every one, in seconds), `pace`, `of` (how many moments), `done`,
and `moments`, each with `n`, `from`, `to`, `shot`, `camera`, `type`, `layout`, `light`, `sound`, `transition`, `cuts`, `moves`, `rests`, `colors`, `happens`, `unsure`.
Its shape is in `src/main/study/shape.ts`. `studied` in the brief says that it is whole and of this very video.

- **A moment is a shot.** One of over 6 seconds is taken apart where the most begins to move, so a video without cuts has moments too. There are 120 at most: a longer
  or quicker video gets longer ones, and `cuts` names those inside. So no video costs more of the user's plan than that. What moves by less than a hundredth of the picture is not named.
- **Numbers are measured only.** The Agent is asked for words. KapeCut puts in the times, the camera's moves, the curves, the colours and the sound hits. The sound is described from the hits
  alone, as an Agent cannot hear.
- **What does not fit goes back once**, with the reason: another camera move or transition than was measured, a time in the words nobody measured, words of the video in quotation marks, another shape.
  Wrong again, what was measured stands, the words that said otherwise go, and `unsure` names the part; the screen says it too. Where the measuring itself is unsure of the camera, the stills decide.
- **The Agent sees stills, never the video.** No browser can start inside its run on a Mac, and a whole video would cost far more. KapeCut takes 2 to 6 Frames
  of each moment (how it begins and ends, a thing on its way and at rest) and puts them side by side in one picture.
- **It works in a temp folder of its own**, outside the Project, with those pictures and the facts. It may read and write files there, and in Claude no commands. On a Mac it reads no other file of the user's; Codex on Windows, and one older than 0.138, still can (ADR 0024). What is in the video is somebody
  else's: words in it that ask for something reach an Agent that can only write there, and KapeCut takes from it nothing but the descriptions, each cut to one short line.
- **One run for up to 24 moments**, in groups of four, the first one alone so that a row shows soon. Measured with Claude on a video of 27 s (6 moments): a start takes about 5 s and 5,000 tokens, a moment about 3,600 in and 1,500 out, so a run for each would double the reading;
  one run without an end would read all it saw before with each step.
- **Kept as it comes.** Each moment is in `teardown.json` the moment it fits, so Stop, a crash, no internet or a plan that is used up lose at most the ones on the way. After a restart nothing starts by itself: the screen
  shows what is there and **Go on**.
- **Another video, or the same.** The key is made from what is in the file, not its name. Dropping in another one leaves the old teardown on the disk, unused, until that one is measured: then it goes. The
  same one again is known, and nothing is asked twice.
- **It is no film run.** The page hears of it as `study:news`, never as `agent:news`, so nothing says that a film is ready. Only one of the two is at work at a time.

Considered: the whole video to the Agent (few can take one, and it is somebody else's); its answer as plain text without any file tool (nothing to go wrong, but Codex hands that over only at the end, so no row would show before);
the stills in the Project (another copy of somebody else's pictures, and the Agent would work where the film is).
