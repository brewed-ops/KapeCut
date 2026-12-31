# Out of the box

A portrait hangs in a museum: the speaker, stiff in a gold frame. On the wall over it stand the rules in black letters: don't lean, don't touch, don't leave. The painting blinks, and breaks them one after the other. Each time the word "don't" comes loose, swings on one nail and falls to the floor, and what is left on the wall is what they do now. The third time they climb out, get what they wanted, and come back to sit on the frame. Then somebody comes, and it is a painting again.

Before any code, find: three things the speaker was **told not to do**, each `don't` and **one word** that is good advice when the first falls off (don't ask, don't rest, don't charge more); for each a **move past the frame** that is that word; the **thing they want** that stands outside; and what the label says before, meanwhile and after. If the word alone is not true, it is the wrong rule.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, heights marked `H` of the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The wall | `#e8806c`, coral, daylight from a high window on it |
| Letters | `#221a12`, their cut side `#5a271c` |
| The frame | old gold, `#b8741e` |
| The painted sky and hills | `#5a8fa6` to `#ecd6a8`, greens under it |
| Label, plinth, skirting | `#fbf8f0` |
| What they want | `#e8541c`, nowhere else |

As long as the speaker is a painting, brown varnish lies on the picture. It goes in 0.4 when they wake.

## Type

Both in `fonts/`, loaded by `motion.js`.

- `Wall Letters` (Young Serif), small letters, no full stops. Two lines, one word each: the first 0.158, the second 0.196. They are things: cut out of board, with a side and a shadow.
- `Label Type` (Courier Prime) for the card beside the picture: a title 0.034, a small line 0.024. It is a joke for those who look, not a caption: nothing in it has to be read.

## Layout

For 9:16.

| What | Where |
|---|---|
| The words | from 0.1 to 0.72 S, their feet at 0.205 S and 0.38 S |
| What is seen through the frame (the `speaker` Part) | 0.58 x 0.712 S from 0.21, 0.506 S |
| The label | left under the frame, 0.1, 1.355 S |
| The thing they want | on its plinth at the right, 0.84 S, before the frame's corner |
| The floor | from 0.89 H; fallen letters lie at 0.905 H and stay for the rest of the film |

## Motion

- **On the wall** (`motion.word`): letters 0.035 apart are pressed on, 1.35 to 1 on a spring (520, 24), each with the sound of a thumb.
- **Off the wall** (`fall`): the word swings by 52 degrees on its first letter's nail for 0.52, then each letter falls for itself, 5.2 S a second and second, jumps twice and lies. `motion.lands` says when they hit the floor: the camera and the other word feel it.
- **Lean** (`who`): a cut from 3 to 4 screen pixels to one of the art, on that Frame before the frame, spring (150, 13). The frame hangs crooked by 4.5 degrees with the weight.
- **Touch**: the thing tips at once and rolls on its foot for 1.6, slower and slower. No word, no breath, the camera 0.13 nearer. Then it stands, and only now the letters fall.
- **Leave** (`walk`): a long look at the word, down behind the sill for 0.4, out in an arc of 0.42 towards the camera, the landing shakes all by 0.022. Then they are large, before everything.
- **Back**: over the sill on a spring (190, 15), legs over it, head over the top.
- **The label** types anew, 24 letters a second, when what hangs there is something else.
- **Camera**: it creeps in by 0.05 on the painting, and nearer when something may go wrong. Hits throw it back.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

24 to 26 s: hang still 4.2, lean 4.3, touch 5.2, leave 5.8, much better 5.2. The first Frame is a painting that does not move for 1.2: that is the hook, so leave it alone. Each rule is said at once and then broken without a word. The breaks get longer and the silences before them too.

The hero moment is the jump, at two thirds. Before it nothing moves for a second but the eyes. After it the frame hangs crooked and empty: hold that until the Scene ends.

The end is the start: a shadow goes by, they freeze, the varnish is back, and the camera creeps in as in the first Frame.

## Avoid

- Rules that are only funny. What is left on the wall has to be worth doing.
- Coming out of the frame all the time. In the first Scene and between two moves they are inside.
- A caption under it: the wall says it.
- Letters that fade. They fall.
- Another thing in the colour of what they want.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 4.2, 8.5, 13.7 and 19.5. A take with pauses: give each Scene the second at which its first word is said.
4. A word on the wall starts 0.06 before it is said. Then the moves, on the gestures: `WAKE` on the first blink, `LEAN` where the head comes forward, `REACH` and `TIPS` where the hand is out, `STANDS` where they breathe again, `DUCK`, `JUMP` and `LANDS` where they get up, `TAKES` where they hold it. The first word `FALLS` 0.2 to 0.4 after the move, never before. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture in the frame. It is cut to 0.58 x 0.712 S; put the eyes at 0.42 of its height, the hair just under its top.

**How to film it.** Upright, from the head to the belt, the face in the middle, a hand's width free at both sides and above. A quiet, plain ground. Sit or stand stock-still for the first seconds, arms crossed, then blink and look into the camera. Lean straight at the camera with a hand at the mouth; reach out to your left (the right of the picture) and pull the hand back; hold your breath for two seconds and only move the eyes; get up and come towards the camera; at the end hold a cup, drink, and freeze as at the start.

**With no cut-out** nobody can come out of a video, so here **the frame** does it, with the person in it: it leans off the wall by 7 degrees and grows by 0.17, slides over to the plinth and knocks at it, jumps down, stands before the camera and hops out of the picture with what they wanted; then it comes hopping back and hangs itself up. That is `plain` in each Scene. The painted hills and the varnish: the varnish stays, the hills are not seen. It is as funny as the other way, only the arm over the edge is missing: so put the reach on the frame's slide, not on the hand.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then the person is painted before the hills of this Style, and head, shoulders and hands really come out over the gold: everything above the sill. When they leave they are so large that the edge of the picture cuts them where the video ends. Film them down to the belt or lower, and no hand may be cut off by the video's own sides.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, 3 in the frame, 4 when it leans out and 5 before the wall, never smoothed or stretched. `pose` is `[[from, name], ...]`; the names are at the top of the file. `say` moves the mouth, `blink` shuts the eyes, `still` stops the breath. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `person` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 270 under the eyes. It has the same poses on the same Frames: arms crossed, a hand at the mouth, both arms out, both hands up, the jump, the cup. Without a voice leave `SAY` empty.

## The place

`room/`, rendered in 3D for this film: `room` the wall and the floor, `frame` with nothing in it, `plinth`, `mug`; `painting` is made of strokes by code. Another thing they want: a picture of it on a clear ground, lit from above left, saved over `mug.webp`, its foot at 0.93 of its height; steam comes from it in `plinth` of `motion.js`, take it out for what is not hot.

## The examples

- `examples/scene-1.html`: a painting that hangs still, blinks, and tells of three rules.
- `examples/scene-2.html`: don't lean. They lean out, and the first word falls.
- `examples/scene-3.html`: don't touch. The mug rolls on its foot, and nobody breathes.
- `examples/scene-4.html`: don't leave. Out over the sill, the coffee, and off to the side.
- `examples/scene-5.html`: back on the frame with the cup. A shadow goes by.
