# Go back

Look at me, says the speaker. Only at me. Nothing else happens here. So everybody looks at the face, and meanwhile the plant becomes another plant, the clock runs on, the cake is eaten. So, what changed? Nothing? Then the tape runs back to the first second, the camera goes from thing to thing, and each one jumps to what it became. And when all is said: the wall was another colour too. You see what I show you.

It is a test, and the viewer fails it. That is why they watch it again.

Before any code, find what this proves **in the user's subject**: something that customers, viewers or beginners do not see although it is in front of them, because somebody pointed at another thing. The last words say it in five words or fewer. If there is nothing it proves, it is only a trick: take another Style.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, boxes parts of the width and the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The room at first | apricot wall `#e08a52`, red boards `#a8432c`, a cloth with red stripes |
| The room after | sea blue wall `#5f97a0`, dark boards, a dark cloth with dots |
| The words | `#1b1214` on label tape `#fff4dc` |
| The pen | `#fff04a`, for the rings and nothing else |

The two rooms are as different as they can be. The larger the change, the better the end, and nobody sees it when it takes five seconds.

## Type

`Deck` (Martian Mono, 800), loaded by `motion.js` from `fonts/`: small letters on a strip of label tape, up to 0.15 high, no full stops, no more than three words on a strip and two strips at a time.

## Layout

For 9:16.

| What | Where |
|---|---|
| The strips | from 0.07 to 0.73 S, the first at 0.1 S, the second at 0.285 S |
| The speaker, head and chest | the `speaker` Part, in the middle, the eyes at 0.41 of the height |
| The things that change | round the speaker: high ones at both sides, low ones on the table. Their boxes are `THINGS` in `motion.js` |

Nothing that changes is nearer to the face than a hand, and none is behind the words.

## Motion

- **The slow change** (`state`): each thing goes from -a to -b in 1.4 to 1.7, the wall and the cloth in 5. No two begin together. While one changes, the speaker does something: a word, a hand, a blink.
- **A strip** (`motion.label`) runs in from the left in 0.22, as from the machine.
- **The tape** (`motion.tape`, `motion.filmAt`): the first 6.4 run back in 1.8, slow, fast, slow. The picture is torn into lines that slip, pale bars climb through it, two triangles blink. It stops with a jolt.
- **A find**: the camera glides to the thing, spring (190, 24), a ring is drawn round it in 0.3, and 0.36 after that it changes in one Frame. 0.65 from one to the next, always faster.
- **The wall**: it changes in one Frame, with a jolt of 0.02.
- **Camera**: still in the first Scene. A moving camera would give the changes away.

## Pace

24 to 26 s: look at me 6.4, what changed 3.6, go back 3.2, there 7, what I show 4.8. A calm start, a pause that is a little too long (they are looking for it), then all goes fast.

The hero moment is the wall, at two thirds. Before it: the camera back out, 1.1 of quiet, a face that knows more. After it nothing moves for a second.

The end is the start: look at me, and behind the words there is a cake again.

## Avoid

- A cut in the first Scene. It would be cheating, and people check.
- Anything that moves by itself in the first Scene: steam, a pendulum, a light that blinks.
- More than six finds.
- A change that is only smaller or a little darker. Another thing, another colour, or gone.
- Telling what it was before the tape has run back.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 6.4, 10, 13.2 and 20.2. In the third Scene the video runs backwards by itself, back to its first Frame; the 10 in `motion.filmAt` is the `startAt` of that Scene, so change both together.
4. A strip starts 0.08 before its first word is said. The `FINDS` are on the words that name them. When the first Scene gets longer, change `TOTAL`, the 6.4 in its zoom and in the third Scene, and stretch `state` in both.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. Put the eyes at 0.41 of the height, and leave the lowest quarter free: the table stands before it.

**How to film it.** Upright, sitting, from the head to the table, the head no wider than half of the picture, on a quiet ground. Look straight into the lens for the first six seconds and use one hand near the face, never at the sides. Then lean back and wait. Name the things and look where they stand: at your right the plant and the clock, before you the cake, at your left the cup and the lamp. Before "and the wall" say nothing for a second.

**With no cut-out** the wall behind the person is their own and stays as it is. The table with its things and the cloth stands before them and changes, so the test works as well. The largest change is then the cloth: make the last strip `and the table`, and say that.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then they sit in the room, and the whole wall behind them changes its colour while everybody looks at them. That is the best end this Style has.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 4 screen pixels to one of the art, never smoothed or stretched. `pose` is `[[from, name], ...]`; the names are at the top of the file. `FIRST` is the same in the first and the third Scene, or the tape would not run back to the same film. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `room` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 170 under the eyes. It needs a face that is looked at, so give it the eyes first. Without a voice leave `SAY` empty.

## The room

`room/`, rendered in 3D for this film, everything twice from the same place in the same light: `room-a` and `room-b` behind the speaker, `cloth-a` and `cloth-b` the empty table before them, `things-a` and `things-b` all that stands on it, with its shadow, on a clear ground. A thing changes inside its box in `THINGS` only, so what is in a box may be anything, but it must not reach over its edge in either picture. For other things make the two pictures of `things` anew without moving the camera.

## The examples

- `examples/scene-1.html`: look at me. Everything else changes, slowly.
- `examples/scene-2.html`: so, what changed? Nothing?
- `examples/scene-3.html`: go back. The tape runs back to the first Frame.
- `examples/scene-4.html`: the plant, the clock, the cup, the lamp, the cake. And the wall.
- `examples/scene-5.html`: you see what I show. Look at me.
