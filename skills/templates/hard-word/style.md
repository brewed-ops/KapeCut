# Hard word

Someone asked for something, nicely. The answer is one word, and it flies in from behind the camera and hits the picture. The picture cracks, waits, cracks on, and breaks. In the still air hang its pieces, and in each large one the speaker is still there and says what comes next. Then the pieces fly home, gold runs into every crack, and when the hard word comes a second time it bounces off.

Before any code, find: the **hard word**, two to five letters that somebody said to the speaker (no, late, too old, sold); three things to do about it in **two words each, with the same first word** (ask again, ask better, ask around); for each what **its piece does** when it is said; and what is true after it is mended. If the film has no hard word, take another Style: it is not a transition.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, heights marked `H` of the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The place in the picture | indigo wall `#1d3768`, brown wood `#5a3a26`, white and pale green bowls |
| Behind the picture | paper `#e9e4da`, light from the upper left |
| The hard word | `#0d0e14`, its sides `#3a3c49` |
| Words on the picture | `#fffaf0`, a dark shadow under them |
| Words on the paper | `#15161c` |
| The edge of glass | `#c4dee8` |
| Gold | `#8d5b12`, `#c98d26`, `#d9a53a`, `#ffe9a8`; it is in the film only after two thirds |

## Type

`Hard Word` (Dela Gothic One) in `fonts/`, loaded by `motion.js`, for everything. The hard word in capitals, 0.44; all else in small letters without full stops: a first line 0.115 to 0.125, a second one 0.15 to 0.165, alone up to 0.19.

## Layout

For 9:16.

| What | Where |
|---|---|
| Words | from 0.1 to 0.72 S, over the head: 0.085 to 0.4 S |
| Eyes | 0.4 H |
| The hard word | on the chest, 0.86 to 1.22 S, never on the face |
| The blow (`BLOW`) | 0.37 W, 0.6 H, left under the chin: so only two or three cracks cross the face |
| A piece in front | its middle at 0.45 H, 0.8 S large, the face in its upper half |
| Pieces that wait | at 0.34 of their size, at the edges |
| The bench | from 0.735 H, before the speaker |

## Motion

- **The hard word** (`motion.block`): from 4.6 of its size to 1 in 0.2, turned by 9 degrees. The camera is knocked by 0.05, the hardest blow of the film. It stays stuck in the glass.
- **Cracks** (`motion.cracks`): 0.34 far at once, in 0.09. Then nothing for 0.6. Then three steps, 3.0, 3.42 and 3.66, each with a tick of the camera: it breaks further by itself, and that is worse than the blow.
- **The break** (`motion.breakAt`, `motion.piece`): nine rays from the blow, and each part between two rays breaks where it likes. The same blow always breaks the same way, so a later Scene can put it together again. The pieces burst for 0.7 and then time nearly stands still. They turn, and those that come at the camera are large.
- **A piece comes to the front** on a soft spring (85, 14) while the last one leaves. What it does is the point: *again* steps out behind itself three times, 0.28 apart; *better* is dull, turns once and is clear; *around* turns its face to the other side.
- **Home**: from the edges to the blow, each `x ** 1.7`, all in 1. A click, 0.014.
- **Gold** (`motion.seams`): runs from the edges to the blow in 1.4, a light before each end. When it meets, a light goes over all of it once.
- **It holds**: the second time the word touches the picture, a ring of light, 0.012, and it jumps back at the camera, turns over and falls out.
- **Words** (`motion.say`): each pressed on from 1.25 when it is said, spring (480, 26); down and gone in 0.16.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

24 to 25 s: the word 4.1, it breaks 4, three pieces 6.6, gold 5.4, next 4.4. The first two seconds are friendly and calm: without them the blow is only noise. After the blow nobody speaks for 1.5.

The hero moment is the gold, at two thirds. No word while it runs. Then `now it holds`.

At the end the gold sinks into the picture in 0.4, the speaker opens their arms, and the first Scene can begin.

## Avoid

- Breaking it twice. It breaks once, and the second blow does nothing.
- Cracks as decoration on other Scenes.
- More than three large pieces, or more than two words with one.
- Gold before the pieces are home; gold words.
- A caption under it: the words over the head are the caption.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** The whole Style works with any plain clip: what breaks is the video itself. Copy it into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 4.1, 8.1, 14.7 and 20.1. A take with pauses: give each Scene the second at which its first word is said.
4. Each line's Part starts 0.04 before its first word, and `times` are the starts of its words. Then the blows, on the gestures: `HIT` where the speaker flinches, `BREAK` in the silence after it, `TURN` 0.25 before each "ask", the second `HIT` where they only look. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. The film covers the whole Frame and is cut at the sides; put the eyes at 0.4 H and leave a third of the height over the head for the words. A face that is not in the middle: move `BLOW` in all Scenes, so that it lies beside the chin.

**How to film it.** Upright, from the belt up, before a ground of one dark or middling colour with a few things on it: a broken plain wall looks like nothing. A quiet light from the side. Ask with open hands and lean in; then flinch as if something hits the chest, both hands up, and hold it for two seconds; say the three short lines with three different looks (a finger, a hand at the chin, a hand at the mouth to somebody beside you); arms crossed and still while the gold runs; at the end look at something that hits you and does nothing, and take a sip.

**A cut-out of the speaker** is not needed. With one, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. It adds the workshop of this Style behind the person and its bench before them, which hides where the video ends. Everything else is the same.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 4 screen pixels to one of the art in the picture and 3 in the pieces, never smoothed or stretched before it breaks. `pose` is `[[from, name], ...]`; the names are at the top of the file. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `whole` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 170 under the eyes, where the bench hides it. It has the same poses on the same Frames: open hands, a lean, a blow, both hands up, a finger, crossed arms, a cup. Without a voice leave `SAY` empty.

## The place

`room/`, rendered in 3D for this film: `room` the wall with its shelves, out of focus, and `bench` with a clear ground. Another place: two pictures of the same size over these two. Things that can break belong in it.

## The examples

- `examples/scene-1.html`: a friendly question, and the word hits. The glass cracks on by itself.
- `examples/scene-2.html`: it breaks, and time stands still.
- `examples/scene-3.html`: three pieces: again, better, around.
- `examples/scene-4.html`: the pieces fly home, and gold runs into the cracks.
- `examples/scene-5.html`: the word comes again and bounces off.
