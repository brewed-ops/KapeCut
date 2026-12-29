# Rule by rule

Someone talks to you, and does not point at the graphic but gets hold of it. The card above starts out bad. Each rule is one thing done to it by hand, seen while it is said, and at the end the card is so simple that there is nothing left to say.

Before any code: find one bad thing the viewer knows from their own life, and three rules that each change how it looks. If a rule changes nothing you can see, it is not a rule for this film.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The wall in the first and the last Scene: lit | `#b9ab9b`, lighter at the upper left, darker at the edges |
| The wall while the rules are told: light off | `#1d2024`, nearly black at the edges |
| Title, number, pill | `#ffffff`, words in the pill `#121316`, the word that comes next `#a9a7a2` |
| The good card | `#fbfaf6`, words `#121316`, lines `#e4e1d8` |
| The one colour | `#ff5a1f`: the dial, the button, the tape in the title |

The bad card may use every colour there is: `#fff3b8` with rows in red, yellow, green, blue, pink, violet. That is its job. With each rule colour goes, and after the third only the one is left.

## Type

`Rule Sans` (Geist, in `fonts/`), loaded by `motion.js`, tracking -0.035.

- Title 0.064 to 0.068, weight 600, one line, 2 to 4 words. Number 0.042 in a white disc of 0.066.
- What the card says when it is fixed: 0.112, weight 650, two short lines.
- A row of the bad card: 0.044, weight 700, its tag 0.029 in capitals.
- The pill: 0.041.
- The last words: 0.128, two lines, the first one grey.

## Layout

From the top, for 9:16:

| What | From the top | Size |
|---|---|---|
| Title line, three dashes at its right end | 0.23 | 0.08 high |
| The card | 0.334 | 0.925 wide, 0.516 high, corners 0.034 |
| The pill with the voice | 0.872 | 0.074 high, as wide as its words |
| The speaker's head | 0.94 | 0.63 wide, cut off by the lower edge |

Title, card and pill are clear of what a platform lays over the picture. The eyes are at about 1.17. The pill lies a little over the head: that ties the two halves together. The microphone stands in front, at the lower edge.

## Motion

Everything on the card is moved by a paw, and starts on the Frame the paw touches it.

- **Blind**: the good card is printed on a roller blind. It is pulled down in 0.3 (spring 210, 22), held, slips, and is up again in 0.17. It opens the film as a promise and ends it as the proof. `motion.blind`.
- **Light**: a pull on the cord, and the wall is dark in 1 Frame. The talk is dark, the promise and the proof are lit.
- **Number, then title**: the disc pops at 0.04 (spring 520, 20), the title rises from behind its own edge when it is said, about 0.75 later, letter after letter.
- **Open a row**: one row grows until it is all of the card (spring 150, 19), the others fall out below, 0.022 apart. Its words go from 0.046 to 0.112 on the way. `motion.kept`.
- **Scrub**: the paw goes back and forth 3.3 times a second, the card shakes with it by half a degree; letters come loose where it was and drop.
- **Write**: 0.056 a letter, the paw at the edge of the newest one, 0.18 to the next line.
- **Wind**: one turn of the dial in three pushes, 1.3 in all; then it rings: 7 degrees, 60 rad/s, gone in 0.75.
- **Shake out**: load 0.25, three shakes of 5, 6 and 8 degrees, then the card tips by 13. What is loose slides out, hangs for 0.3, falls. One row lands on the speaker's head.
- **Pill**: each word comes in grey 0.12 before it is said and turns black; the width follows on a spring (380, 27); each new phrase pushes the old one out at the top.
- **Camera**: it breathes, 0.002 of `S`, as if held by hand. It goes in by 5 to 20% for the dial and for the one long look. No cuts inside a Scene.

## Pace

26 to 30 s: the promise 4, each rule 4.5 to 7, the end 7. About 2.5 words a second, never more than 6 at once in the pill. Something on the card changes every 1 to 1.5 s, but after the shake there is 1 s of silence where only the eyes move. That is the joke, so do not cut it short.

The last move is a hand at the cord: the light goes on, and the first Frame is lit.

## Avoid

- A change on the card that no hand made (with a Video file: one that no gesture or word fits).
- A speaker who only talks. In each rule it touches, holds, or gets hit by something.
- Whole sentences in the pill, or words that are not said.
- A bad card that is a little bad. It has to hurt.
- Icons, glass, a colour that runs into another, more than one button.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // Wispy
```

**A person instead of Wispy.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take for the whole film these are the start times of the Scenes, as they are in the examples.
4. Put the words in `SAY` at the times they are said in the video: `[from, to, word]` in Scene time. Pill, level and title follow from it. Move the actions of the card (the constants at the top of the Scene, like `RUB`, `WIND`, `TIP`) to the gestures.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture so the eyes are at about 1.17 `S` from the top and the head just touches the pill. The video lies over the wall, its upper edge melting into it, so film in front of a plain wall. For the light going off, film the rules in a darker room, or keep the wall lit: `motion.wall(g, u, wall, 1)` in all Scenes.

Nobody's arms reach out of a video, so what `act` says about paws has no effect then. The card still does all it does: let the person point up, wipe the air, turn a hand, shake both fists, and set the moves on those gestures. In the last Scene the person stays unless the video ends: cut to a Frame without them, or leave the lower half to the last words. The small Wispy on the card may stay or go. The sound of the video does not play: give it as an Audio file.

**Wispy.** `wispy.js` draws it from its Part. `say` moves the mouth, `look` the eyes, `reach` the paws, `pose` the mood; the top of the file lists all of it. `motion.along` lets a paw follow a thing exactly. Wispy belongs to BrewedOps and is not under the MIT License of the rest: keep it for films about Wispy, and put the user's own video in for all others.

## The examples

- `examples/scene-1.html`: the bad list, the promise on the blind, the light goes off.
- `examples/scene-2.html`: rule 1. One row opens, is scrubbed off and written again.
- `examples/scene-3.html`: rule 2. The dial is wound and rings.
- `examples/scene-4.html`: rule 3. The board is shaken out; one row lands on the head; silence.
- `examples/scene-5.html`: before and after, the button, the speaker goes to work, the last words.
