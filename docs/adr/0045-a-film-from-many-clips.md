# 0045 A film from many clips

**Why.** Somebody came home with 101 clips, 78 minutes, and wanted a film of 5 to 6 minutes. The AI got pictures of the first 12 clips and had to write a page for every Scene: it saw too little, and an ordinary AI plan
was used up long before the end. So KapeCut does what needs no AI, and the AI does only what needs one (#152).

**When.** With more than 12 clips or over 10 minutes of them (`isMuch` in `src/renderer/footage/footage.ts`). With fewer all is as it was. It is one kind of film: what comes out are Scenes, Strips, sounds and things over the film as
in any other, so Play, Export, Undo, the arrows and Replay build need no rule of their own for it. A film that follows a video, or has a Speaker, is planned as before, and the AI gets the good moments in place of pictures of the clips.

## Looking at everything

- **On this computer, once** (`src/main/film/clip-looks.ts`): each clip is cut into stretches of 12 seconds on average, 20 at most, where its picture changes. Each has one small picture and what is cheap to know: dark, blurred, shaky, still, plain
  borders, nothing to see, like an earlier one, and when somebody speaks. It is kept by file in `.kapecut/looked`, so a stop loses only the clip at hand, and a clip is never looked at twice.
- **Only whole pictures of the file are read** where there are enough of them. That makes an hour cost about a minute. Half of the processor, at low priority: the rest is the user's.
- **What is measured is a hint.** The AI is told so. None of the 24 bad clips of the trial was missed; some soft or still pictures that were meant so were marked as well.
- **What is said** comes from the hearing for captions (ADR 0023), all of it, split over the groups and never cut off at a length. It is heard only when the user said Yes to captions: a No fetches and hears nothing, and the text then only says where there is sound.

## The good moments, in groups

The AI goes through up to 120 stretches at a time, as text and as sheets of numbered pictures (`clip-index.ts`), and writes the good moments into `.kapecut/moments`, a file for each group, named after what is in it. A group that
has one is not gone through again, so a run that was cut short goes on with the next, and new clips cost only their own groups. Each group is a run of its own: nothing of the one before is paid for again.

- **The numbers stand on the pictures** in digits KapeCut draws itself: not every ffmpeg can write text.
- **Limits**, set by a trial on made clips (the numbers are in #152): 300 clips and 3 hours. What is over that is said before Start, and the AI knows those clips by name and length only.

## Picks

- The AI writes a list (`.kapecut/picks.json`): which seconds of which clip, in chapters, each with its own few words and **one reason of a fixed list**: strong opening, funny, emotional, tells the story, good to look at. Five, as a longer list is not read.
- **The film opens with the strongest moment**, unless the user asked for the order of time.
- **KapeCut checks it** (`picks.ts`) and puts right what it can: a file that is not there or a second outside the clip goes, a cut inside a word goes to its edge, and what is in the film already is taken off. Only when the length is off by more than
  a quarter, or nothing is left, is the AI asked once more, and not a third time. At most 120 moments.
- Asked for no length, it makes 2 to 3 minutes.

## The user sees them first

A strip of pictures for each chapter, before anything is cut: take out and put back, move, play, or ask for others in words. **It goes on by itself after a minute** when nobody does anything, and waits for a word once something was changed. A taken out one
keeps its place, dimmed, so nothing has to be undone. After Stop, or once KapeCut was closed, Start shows them again without a run of the AI, as long as the words of the user and their files are the same.

## The cut, and the chapters

- **KapeCut cuts them itself**, each as the page of ADR 0031 with a Strip that shows its seconds, and its voice. That costs the user nothing, and the film is there at once. They count as the user's own: a run of the AI that takes one out or trims it has it put back.
- **Then the AI makes it a film, a chapter at a time** (`chapter.md`): a title, a few words on top, pictures over a voice, one way in, and a Scene of its own where no clip can show it. The first one writes down how the film looks for the others, as each is made by a
  run that knows nothing of the one before. Each is saved whole. When the plan is used up the film plays as it is, and Go on does the next chapter.
- The look over the film at the end shows the AI its own Scenes and those with a fault, not a hundred of the user's own clips.

## A film of 120 Scenes

- **Every page stays open, but a clip far from the playhead gives back what it draws with** (`rest` in `scene-pages.ts`): its canvas, the picture of its clip and the open file, some 25 MB each. The page itself costs next to nothing, and so its Parts, hand edits and words are
  there for the Timeline and Replay build as before. The next draw has all of it again. Only pages KapeCut made can do it (`window.rest` in `own-page.ts`), as they set all of their canvas anew for each Frame; a Scene an AI wrote keeps its own. The Export does the same with the Scenes behind it.
- **A text that changes with every Frame is changed in place** (`write` in `dom.ts`). Another text node had the browser work out the look of the whole window anew for each Frame, 45 ms with 120 Scenes.
- **Whether a clip is there is answered without the clip** (`headOf` in `ranged.ts`). Before, some megabytes of each stayed in memory.

Measured on a Mac with 16 GB, 120 Scenes of 1920 x 1080 from 101 clips, 332 seconds: it opens in 5 seconds and takes 3.2 GB at most while the playhead goes through all of it (5.4 before), of which 1.8 are in use. It plays at 60 pictures a second (20 before). Its Export took 129 seconds and 2.3 GB at most.

Considered: closing the pages far from the playhead. It saves little more, and each edit, undo and search through the film would have to wait for pages to open.

Considered: the AI writes all pages, in more runs. It costs a page per moment, and what it does there is what KapeCut can do by itself.
Considered: no stop to look at the picks. A wrong pick then costs a change of a finished film, and the user cannot tell why something is in it.
Considered: waiting for the user for as long as it takes. Who walks away while it works would come back to no film.
Not built: cuts to the beat of music, who is who, clips that are made.
