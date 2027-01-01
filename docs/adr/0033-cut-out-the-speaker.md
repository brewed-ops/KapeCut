# 0033 Cut out the speaker: which model, and which file

**Status.** Quick is built, with PP-MattingV2 ([how](#as-built)). Careful, with BiRefNet, is not: the owner still decides on its training data.

**Why.** Words and things should be able to go behind a person. So a video of a person becomes a second video without its background, on the user's own
computer, offline and without AI usage. The first video stays as it is.

## How it was tried

On 2026-12-31, on an Apple M5 with 16 GB that did other work at the same time, so times are good to about a quarter. Each model ran in a hidden window of KapeCut's own Electron
(45.8.3) with `onnxruntime-web` 1.31.1 (MIT): on the graphics chip (WebGPU), and on the processor (WebAssembly, 4 threads). Five clips of 720 x 1280 or 1280 x 720, the same 24 Frames of each:

- **Known truth:** a man from a green screen and KAPE, both laid over a kitchen that moves as in a hand, so the right cut-out is known for every pixel.
- **Real:** curly hair in fast motion with hands before a wall of coloured boxes; a dark room with a chair; sunglasses and a camera held up, on a sofa.

The real clips and the man are stock footage whose licence says "can be used in your commercial and non-commercial projects, for free". None of it is in this repo.

## Licences, read at their source

| Model | What decides | May ship |
|---|---|---|
| MediaPipe Selfie Segmentation | Model card: "LICENSED UNDER Apache License, Version 2.0" | yes |
| MODNet | README: "The code, models, and demos in this repository [...] are released under the Apache License 2.0" | yes |
| PP-MattingV2 | PaddleSeg README: "PaddleSeg is released under the Apache 2.0 license". The weights are in its list of models, with no terms of their own. What they were trained on is not said | yes |
| BiRefNet lite | README: "yes, the released weights may be used commercially, provided you comply with the MIT License". It also says of its training sets: "some of them are non-commercial / research-only", and gives its own reading, "not legal advice", of why that does not bind a user | yes by its licence, see below |
| BEN2 (base) | `license: mit`, for code and weights. Trained on DIS5K and pictures of its maker's own | yes by its licence, as above |
| Robust Video Matting | "Code is re-released under GPL-3.0 license" | no: KapeCut's licence forbids selling, the GPL does not let that be added |
| RMBG 2.0 | ruled out before | no |

ADR 0023 did not take speech models whose data is for non-commercial use. By that same rule BiRefNet falls out, and BEN2 has to be looked at again.

## What was measured

"Edge wrong": how far the cut-out is from the truth in a band of about 6 pixels either side of the edge, on the man; 0 is perfect. "Jumps": of pixels near an edge where the picture itself stands still, how many
change by more than a tenth from one Frame to the next, on the man / in the dark room. "A minute of video": 1800 Frames at 30 a second, worked out from the time of one Frame with
reading and scaling it, without writing the file. Memory: the most that all of the test app's processes held.

| Model, size it works at | To fetch | A minute of video, graphics | Processor | Memory, graphics | Edge wrong | Jumps |
|---|---|---|---|---|---|---|
| MediaPipe, 256 | 0.5 MB | 1 min | 1 min | 0.5 GB | 16.4% | 22 / 39% |
| MODNet, 512 | 26 MB | wrong pictures | 25 min | 0.6 GB (processor) | 6.4% | 7 / 30% |
| **PP-MattingV2, 512** | 36 MB | 5 min | 12 min; 33 on 1 thread | 1.2 GB | 5.0% | 5 / 16% |
| **BiRefNet lite, 512** | 98 MB | 29 to 37 min | about 115 min | 4.6 GB | 6.7% | 5 / 26% |
| BiRefNet lite, 1024 | 115 MB | about 57 min | out of memory | 6.8 GB | 5.1% | 5 / 12% |
| BEN2, 1024 | 219 MB | 66 to 77 min | over a minute for 3 Frames, stopped | 5.1 GB | 8.8% | 15 / 12% |

To that comes the engine, 29 MB (7 MB packed).

**By eye:**

- **PP-MattingV2** is as good as the best on a person who talks before a calm ground, dark room and hands too. Before the coloured boxes it leaves scraps and bites pieces out of the hair. It drops the held camera, keeps pieces of the sofa
  and tears the sleeve. It does not see KAPE at all: it knows people only.
- **BiRefNet at 512** keeps hair, fingers, glasses, the held camera and KAPE. It takes a little of the wall along beside fast hair, and part of the sofa.
- **BiRefNet at 1024** has the cleanest hair, but loses most of the held camera.
- **BEN2** keeps the camera, and the sofa and the chair with it. **MediaPipe** is soft and loses hair. **MODNet** cuts holes into the shirt.
- **All of them** make a hard edge where hair is blurred by motion, and none knows the Frame before.

**The graphics chip can be wrong without an error.** MODNet's cut-out on it differed from the processor's by 51 of 255 on average, in both precisions. The others agreed (0 to 0.2). So KapeCut
has to compute one Frame both ways before it trusts a computer's graphics chip, and take the processor when they differ.

**A larger or smaller working size** does not help PP-MattingV2: at 384 it takes 3 minutes with the same edge (4.9%), at 768 9 minutes with a worse one (6.0%).

**Steadier by a rule of our own** (where the picture stands still, the cut-out follows slowly) is not taken as tried: on the man jumps fell from 4.7 to 3.7%, on other clips they rose.

## The file

Written and read back by the app's own `mediabunny` in Electron, 48 Frames of two clips at 720 x 1280, 24 a second.

| | MB a minute | Shape off, of 255 | One file any player opens |
|---|---|---|---|
| **WebM, VP9 with alpha, 4 Mbit/s asked** | 30 to 37 | 0.6 to 0.8 | yes, see-through in browsers |
| the same, 8 Mbit/s | 48 to 64 | 0.5 to 0.8 | yes |
| MP4, H.264, the shape below the picture, 8 Mbit/s | 41 to 62 | 0.03 to 0.14 | shows two pictures |

**VP9 with alpha in WebM.** Every Frame was the same bytes read in order and out of order (5 of 5 in each file), at some 5 ms a Frame. No new program: the encoder is in Electron. `kcVideo` can read it, with one change: its canvas has to be
cleared before each picture, or the Frames before show through. The user's sound stays the clip's own voice file (ADR 0017).

## If it is built

- The engine and the model are fetched on first use by `src/main/fetched.ts`, with size and SHA-256, at a fixed commit. PP-MattingV2: 35,947,281 bytes, `dd92d01d9696352ad5036f7f9a4c8515cb7de552f2580e29b3556cf5b9f04cc5`. BiRefNet lite 512: 98,484,532 bytes,
  `eff9216bb2f9d3f023d9c2b7196845a7485739ab1f231593633e4d2344ffc516`. Both are copies in another format made by others. Of PP-MattingV2's, 200 places taken at random from the maker's own file were all in it; BiRefNet's was not compared.
- In a hidden window of its own, as it needs WebAssembly allowed and several threads, which the editor's page need not have.
- Only the seconds the film uses, as even the quick one takes 5 times as long as the video.

## Not measured

- Windows, and any weak computer. No number is guessed. The file's Frames were not compared between Mac and Windows either.
- 1080p and longer clips than 3 seconds. The models work at their own size, so only reading, scaling and writing grow.
- Several people, a real chair with arms, a person far away, a hand-held microphone.

## The choice

1. **Two speeds (proposed).** Quick is PP-MattingV2, and is what the button does. Careful is BiRefNet at 512, fetched only when it is asked for, for busy grounds, held things and drawn characters. It needs the owner's yes to its training data.
2. **Quick only.** One download of 36 MB and no open question, and it stays weak at held things and busy grounds.
3. **Careful only.** One result, better on hard clips, at half an hour for a minute of video on a fast Mac.

Built on 2026-12-31: Quick alone. Careful can be added later, see below.

## As built

- **One button**, "Cut out the speaker", for a picked clip. A still of the first good Frame comes first, with how long it will take on this computer. Go on works out the rest while the user edits.
- **What is fetched**: engine and model, 65 MB in all, once, into KapeCut's own folder (`src/main/cut-out-tools.ts`), checked by size and SHA-256.
- **Another model** is one entry: `MODEL` in `src/renderer/cut-out/job.ts` (file, working size), its file in `cut-out-tools.ts` and its notice. One that takes or gives other numbers also changes `given` and `find` in `cut-out-page.ts`. The rest knows no model.
- **The graphics chip is checked** on one Frame against the processor each time. Over 3 of 255 apart on average, the processor does it.
- **Pieces of 5 seconds** on disk, so a crash or a closed Project costs one piece at most. They are joined as they are, without working anything out again.
- **The file** has the clip's own seconds, only those the film uses and one more at both ends. The film gets a new page for that Strip alone; the clip's voice and every hand edit are copied to it, and Undo brings the old page back. Outside its seconds the page draws the clip.
- **The final check** holds a voice to the cut-out as it does to the clip.
- **A clip played faster** needs fewer pictures of each second, so its cut-out has fewer. How many is kept with it (`fps`, left out when it has all of the clip). Back at a lower speed it does not count as whole any more, and the button is there again. One from before that was kept counts as
  whole at every speed.
- **A clip whose silences were cut** is one clip to the user: its pieces lose their background together, and get it back together, each in one step. Pieces belong together when nobody speaks in what is missing between them (`piecesOf` in `pauses/silences.ts`, by what ADR 0040 keeps). It is looked at again when the
  cut-out is done, so silences may be cut meanwhile. Pieces split by hand each stay their own. The silences between the pieces are worked out too, as it is one file.

**Working size 512 stays.** At 384 it is 40% faster with the same clean edge, but loses more of the hands in the dark room (jumps 19.3 instead of 15.6%).

**Cleaning up the mask** is taken, as it helps a little and hurts nothing: loose pieces under 1% of the person go, holes under 0.2% are filled. Jumps fell on the curly hair from 38.6 to 34.0%, in the dark room from 15.6 to 14.5%,
with the held camera from 40.5 to 39.4%, on the man from 4.70 to 4.62%; the man's edge stayed at 5.03%. With a limit of 10% a hand was lost, and clearing faint pixels made the edge worse, so neither is done.

**A poor cut is said, never hidden.** "Rough" is more than 30% of the still pixels at the edge jumping. In the app the dark room, which looks good, has 21%, the curly hair 38%, the held camera 47%. The first look takes 4 Frames at 5 places: over all the places it could have looked at, that gave 19 to 24% for
the dark room and at least 34% for the other two. With 2 Frames a place it warned wrongly. No person in most of these places, as with KAPE, and nothing is made.

**Time**, on the same Mac: 58 seconds for 9 seconds of 1080 x 1920 at 30 a second, so about 6 and a half minutes for a minute; 99 seconds while other work kept the Mac busy (it had said "about a minute"). 3 seconds of 720p at 24 took 10 to 28. The still comes after 11 to 13 seconds on the busy Mac. The file has 66 MB a minute at 1080p.

**Not built:** the button for a clip that lies on top of the film ([since then it is](#over-the-film-137-2027-01-01)), and Careful. **Not measured:** Windows, weak computers, clips over 9 seconds, several people.

## Joined and proven (#136, 2027-01-01)

- **The clip keeps its name.** The page for a cut-out is `<page>.cut-out.html`, the one with the background put back `<page>.with-background.html`. On screen both go by the name of the first page, and while one of them is in the film the others are not under "Not in the film" (`viewer/clip-name.ts`).
  A user who takes the clip with its background out, with the cut-out still in the film, does not see that page there either: Undo, Put the background back or Media brings it back.
- **Cut out once more**, for a clip that was made longer: the page is taken as it is with the new file in it, so what an AI put behind the speaker stays. Put the background back gives the plain clip; Undo brings the rest back.
- **The Export is the Stage.** With a picture and words behind the person, the edges of the person are on the same pixel in both, on every Frame looked at. A film without a cut-out has the same page, byte for byte, and four Frames of one were the same in 0.2.1 and here.
- **An older KapeCut.** 0.2.1 opens such a film and says nothing: `kcVideo` there does not clear its canvas, so each picture of the speaker stays under the next. Released versions cannot be changed, but the page runs in them. So it asks for `kcVideo.seeThrough`, and without it draws
  "The speaker of this clip is cut out. This KapeCut is too old to show that. Update KapeCut, then open the film again." The Export stops with the same words. Tried in 0.2.1. A page an AI wrote by itself around the see-through file has no such words. When 0.2.1 writes `footage.json`, it drops the list of cut-outs; their files stay.
- **From here on** `format` in project.json is a number: over 1, KapeCut refuses the film and says that a newer one made it. Nothing writes it yet. The first change this version would show wrongly writes 2.
- **An AI was asked for real**, once: DeepSeek (deepseek-flash), "Put the words NEW MENU very big behind the person, and make what is behind them a warm orange", on a drawn person. It changed the page as the skill says, in under a minute, and right after the balance of the account had not moved by a cent, with the words as a Part between the ground and the person. The head covered the middle of both words, so the skill
  now says where such words can still be read. That line was not tried.
- **Notes** pinned on a clip stay with the page they were pinned on, as when a clip is swapped.

## Over the film (#137, 2027-01-01)

- **The same button, dialog and file** for a clip that lies over the film (ADR 0031). Such a clip is no page but an entry of `over`, so that entry gets a `cut`: `{ "file": "footage/talk.cut-out.webm", "from": 1, "to": 5 }`, in seconds of the clip.
  Its `file` stays the clip. So its place, size, Points, times, hand edits and the sound cut along with it stay without a rule of their own. It is one step for Undo, and Put the background back takes the `cut` out.
- **`kc-parts.js` draws it**: the cut-out where it has pictures, the clip where it has none. Over the film there is no ground, so what is below shows, on the Stage and in the Export, which draw it with that one file.
- **Only what is seen is worked out**: up to the end of the film and of the clip. A clip that lies there longer than it is holds its last picture, and so does its cut-out.
- **An outline** set by hand goes around the box as before, but is no longer filled behind the person. A shadow is that of the person.
- **The final check** takes a clip for a thing that hides words by its box. One with a `cut` it leaves out, as words beside the person can be read. That a person hides words is therefore not told.
- **An older KapeCut** does not know `cut` and shows the clip with its background. Tried with the `over.mjs` of 0.2.1: no fault is told and nothing is drawn wrongly, so `format` stays as it is.
- **Tried with the real model** on a drawn person, 3 seconds of 720 x 1280 at 24, small and in a corner by Points, over a Scene of moving words. The still came within 14 seconds of the start of KapeCut, the rest took 25. On each of 5 Frames, under 0.5% of the values in the Export were more than 40 of 255 from the Stage, which is the encoder at the edges.

**Not tried:** a real person over the film, Windows, two cut-outs over each other, play in time on a weak computer.
