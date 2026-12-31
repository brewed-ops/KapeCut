# 0033 Cut out the speaker: which model, and which file

**Status.** Measured, not built. No model wins on licence, quality and speed at once, so the owner chooses (end of this page).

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
