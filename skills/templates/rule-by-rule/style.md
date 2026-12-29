# Rule by rule

Someone talks to you under a card. The card starts out bad. Each rule is one thing that happens to it, seen while it is said, and it leaves one thing that gets better before your eyes: first picked, then cut into pieces, then built piece by piece, until the lights go on. The rules are in the picture; the title only names them.

Before any code: find one bad thing the viewer knows from their own life, one **object** that stands for the good version (a shop, a boat, a dish, a phone with your app), and three rules that each change what is on the card. If a rule changes nothing you can see, it is not a rule for this film. The object needs detail and depth: its last state has to be a picture somebody would keep.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The wall in the first Scene: lit | `#b9ab9b`, lighter at the upper left, darker at the edges |
| The wall while the rules are told: light off | `#1d2024`, nearly black at the edges |
| Title, number, pill | `#ffffff`, words in the pill `#121316`, the word that comes next `#a9a7a2` |
| The good card | `#fbfaf6`, words `#121316` |
| The one colour | `#f4581c`: the tape in the title, the ticks, the knob of the cord, and on the object |
| The evening | `#0d1026` over `#4b2c56` to `#ee8a4c` at the ground; lamp light `#ff9646` |

The bad card may use every colour there is: `#fff3b8` with rows in red, yellow, green, blue, pink, violet. That is its job. After the first rule only the one colour is left.

## Type

`Rule Sans` (Geist, in `fonts/`), loaded by `motion.js`, tracking -0.035.

- Title 0.068, weight 600, one line, 2 to 4 words. Number 0.042 in a white disc of 0.066. The title is hit by what happens on the card: its letters jump, one after the other, away from the blow (`motion.head`, last argument: `[[time, how hard], ...]`).
- A row of the bad card: 0.044, weight 700, its tag 0.029 in capitals.
- A job on the good card: 0.043, weight 650, its time 0.028 under it.
- The pill: 0.041.
- The last words: 0.122, two lines, the first one goes grey when the second lands.

## Layout

From the top, for 9:16:

| What | From the top | Size |
|---|---|---|
| Title line, three dashes at its right end | 0.23 | 0.08 high |
| The card | 0.334 | 0.925 wide, 0.516 high, corners 0.034 |
| The pill with the voice | 0.872 | 0.074 high, as wide as its words |
| The speaker's head | 0.94 | 0.63 wide, cut off by the lower edge |

Title, card and pill are clear of what a platform lays over the picture. The object may stand out over the card's upper edge: that is the depth. The microphone stands in front, at the lower left. At the end the card opens and its picture is all there is.

## Motion

- **Blind**: the good version is printed on a roller blind. It is pulled down in 0.3 (spring 210, 22), held, slips, and is up again in 0.17. A promise, not yet kept. `motion.blind`.
- **Light**: a pull on the cord, and the wall is dark in 1 Frame. `motion.cord`.
- **Number, then title**: the disc pops at 0.04, the title rises from behind its own edge when it is said, about 0.75 later, letter after letter.
- **Shake out**: load 0.25, three shakes of 5, 6 and 8 degrees, then the card tips by 13. What is loose slides out, hangs for 0.3, falls. One row lands on the speaker's head, and there is 1 s of silence.
- **Too big**: the object shoots up behind the card's edge (spring 170, 15), far larger than the card, and knocks the last row out.
- **Cut**: four blows, 0.32 apart, on the Frame the arm is stretched out. One step back at the first (spring 120, 17), then each blow lifts what is above it (spring 230, 13).
- **Land**: a piece falls in 0.24, hits, the card dips, dust, the tick, the letters jump. The gaps get shorter: 0.76, 0.59, 0.39, 0.34.
- **Lights**: evening comes in 0.6, then 0.2 of nothing, then three lights 0.16 apart. They light the room and the speaker too.
- **Card**: turns a little around its upright axis all the time (4 degrees), 6 to 11 at a hit. `motion.board` with `turn`; `motion.lean` moves what stands in front of it.
- **Into the window**: 1.2, slow and then very fast, until the first Frame fills the picture.
- **Camera**: it breathes, 0.002 of `S`, as if held by hand, and shakes with each hit. The near view of the speaker is a cut inside the Scene, not a slow zoom.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur; only its way does.

## Pace

26 to 30 s: the promise 4, the rules 6.4, 4.7 and 8, the end 5.3. About 2.5 words a second, never more than 6 at once in the pill. Something changes every 1 to 1.5 s, except twice: after the row lands on the head, and before the lights go on. Do not cut those short.

The hero moment is the lights, at about four fifths. The last Frame is the first one, seen through a window of the object, so the film can run on from its end.

## Avoid

- A change on the card that no gesture, word or blow belongs to.
- A speaker who only talks. In each rule it holds, cuts, points, or gets hit by something.
- An object made of flat shapes and icons. A photo, a render or a drawing with light in it.
- Whole sentences in the pill, or words that are not said.
- A bad card that is a little bad. It has to hurt.
- Glass, a colour that runs into another, buttons.

## The object

`motion.shop` draws it from pictures in `shop/`, all cut from the same stage of 750 x 750, so they fit on each other. `PIECES` in `motion.js` says where each one lies on it: `[x, y, w, h]`. For your own object:

1. Render, photograph or draw it from one place that does not move: whole by day (`day`), the evening with its lights off (`off`) and on (`night`), and each piece alone (`base`, `front`, `room`, `awning`, `roof`, `cup`), all with nothing behind them. A stage of 1350 x 1350 pixels is enough.
2. Crop each to what is in it, save it as `.webp` in `shop/` and put its place into `PIECES`. `GROUND` is the middle of its foot.
3. In `scene-3.html` and `scene-4.html`: `PIECES` and `ORDER` say which pictures make one job and what stands in front; `LIFT` how far apart they hang; the `job-` Parts name them.
4. In `scene-5.html`, `WIN` is the spot the camera goes into: a window, a screen, a door. Its light is replaced by the first Frame.
5. `shop/first.webp` is the first Frame of `scene-1.html` (`?t=0`), 1080 x 1920. Save it again when that Scene changes.

Without pieces, the same three rules work with one picture and three states: use `day`, `off` and `night` only and let the second rule push in on details.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take for the whole film these are the start times of the Scenes, as they are in the examples.
4. Put the words in `SAY` at the times they are said in the video: `[from, to, word]` in Scene time. Pill and title follow from it. Move the actions of the card (the constants at the top of the Scene, like `TIP`, `CUTS`, `LANDS`) to the gestures.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture so the eyes are at about 1.17 `S` from the top and the head just touches the pill. The video lies over the wall, its upper edge melting into it, so film in front of a plain wall. For the light going off, film the rules in a darker room, or keep the wall lit: `motion.wall(g, u, wall, 1)` in all Scenes.

A video keeps its place: `pose` does nothing then, `move` and `close` do. Let the person pull a cord, shake both fists, chop with a flat hand, point up, and set the moves on those gestures. In the last Scene leave the `speaker` out and give its place to the object. The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, never smoothed, stretched or turned. It moves by changing its pose on the Frame of a word or a blow, with a small hop. `pose` is `[[from, name], ...]`; the names are at the top of the file. `say` moves the mouth, `blink` shuts the eyes, `close` is the near view. KAPE belongs to BrewedOps and is not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about: a customer, the maker, or the thing itself with two eyes. It works on the card: it holds it, shakes it, cuts it and puts the pieces on, so its hands are what one looks at. It has KAPE's place, size and light, and a new pose on the same Frames. KAPE is drawn in `speaks` of `motion.js`: copy that function into a script of your own and draw yours where it calls `kape.draw`. Draw it whole, down to where the picture or the table cuts it off, with both hands to be seen and the light on all of it: a body that goes dark under the chest looks unfinished. Draw it in one script that every Scene loads: hair, skin, clothes and colours are the same from the first Frame to the last, also where it is small, printed or in a photo. Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it. The pill with the microphone goes with the voice: leave it out.

## The examples

- `examples/scene-1.html`: the bad list, the promise on the blind, the light goes off.
- `examples/scene-2.html`: rule 1. The board is shaken out, one row lands on the head, silence; what is left is far too big.
- `examples/scene-3.html`: rule 2. Four cuts, five small jobs.
- `examples/scene-4.html`: rule 3. One piece, then the next; evening; the lights go on.
- `examples/scene-5.html`: the card opens, the last words, a sip, a guest, and into the window where it began.
