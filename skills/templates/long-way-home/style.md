# Long way home

Someone tells of a long search. Their words stand beside them, white and yellow, stacked by size. Then the film goes where they went: into the phone, over a map from stop to stop, into a folder that cannot hold it all. One yellow line follows every step. Nobody says what it is until the camera goes up and the way itself has drawn the thing they were looking for. It gets small, lands on the one in their own hand, and is gone.

Before any code, find: the thing that was looked for, with an **outline a child would know** (cup, house, key, shoe), four to six stops that each fail for a reason of one word, and the place where it was all the time. It must be in the first Scene already, in plain sight. If the thing has no outline, take another Template.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The line, the words that count, the folder, the pins | `#ffd90f` |
| The other words | `#ffffff`, on a pale ground `#14110d` |
| The pale ground of phone and folder | `#e9ebee` |
| The map | brown paper, about `#a48a66`, darkened by 0.26 near and 0.4 from far |
| The room | dark green, dark red, warm small lamps |

Yellow is the line's colour. Nothing else in a picture is yellow, only what belongs to the search. A yellow word throws light: on the side of the speaker it stands on, and on the table.

## Type

`Way Sans` (Mona Sans) in `fonts/`, loaded by `motion.js`. Weight 860, tracking -0.05, words 0.07 closer than normal.

- Beside the speaker: 3 to 5 lines, each its own size. Small words 0.07 to 0.09 white, the ones that count 0.14 to 0.21 yellow, the last one largest.
- A verdict on the map: "Too" 0.13 white, its reason 0.275 yellow below it.
- Alone: 0.3 white over 0.43 yellow. At the end 0.15 over 0.38.
- Sentence case and a full stop at the end of what is said. Two sizes next to each other differ by at least 1.4 times.

## Layout

For 9:16. The speaker's eyes at 0.335 of the width and half the height, so the right half is for words; for the sip in the middle and larger. Words start 0.02 to 0.085 right of the middle and keep 0.05 from the edge.

The phone is 0.62 wide with its words over it. On the map the walker stands at 0.8 of the height, 0.17 beside the middle, and the picture of the stop hangs over them on a pin; the verdict lies across its upper corner. From far the drawing takes 0.45 of the width and has the middle for itself.

## Motion

- **Words**: `motion.word`. Thrown at the picture from 1.9 times their size in 0.13, squashed for a moment; the words that stand already are knocked by it. They leave to a side in 0.24, `x ** 2`.
- **Into things**: the camera goes through the phone in the hand (0.58, `x ** 3`), out of the screen on the other side (0.62), into the first picture of the list, and that picture falls onto the map.
- **The list**: thrown by a thumb, runs down with `exp(-4.2 t)`.
- **The walk**: 0.42 from stop to stop, a step each 0.09, then 0.5 of rest. The line grows out of the shoes. A picture swings on its pin by 16 degrees and dies at 3.4.
- **Onto the pale desk**: the camera tilts down off the map in 0.45, and the desk is in the shade. Its light spreads from where the last picture drops in, in 1.1 (`motion.spread`). Never let a pale ground come at once after a dark one.
- **The folder**: gulps the last picture, swells for 0.8, shivers, and bursts. 61 pictures fly in 0.5 to 0.85 until nothing of the ground is left.
- **The rise**: from the walker to the whole map in 1.7, `x ** 2.1`: slow for a second, then all at once. It stops on the last word, and a light runs once round the drawing.
- **The landing**: the line leaves the paper in 0.8, `x ** 2.4`, the room comes up behind it, it closes round the real thing, rings once and runs out.
- **Blur**: `motion.film` around every Scene. Pose, mouth and the side the walker looks to are taken from `motion.now`, once a Frame: they change between two Frames and never blur.

## Pace

24 to 28 s: the want 4.2, the list 3.5, the stops 5.7, the folder 3.5, home 5, the end 4.2. The stops get no longer than 0.95 each, the first one 1.2. Still moments: 0.7 on the words over all the pictures, 1.2 on the finished drawing, 1.4 on the last words.

The last picture is the first one: same corner, same thing in the hand.

## Avoid

- Showing the drawing early, or a stop from so far that it can be guessed.
- A line that is only decoration. Every bend is a way someone went.
- Reasons of more than one word, or two that mean the same.
- Names, marks or screens of real shops and apps. Claims with a number that could be taken for a real test.
- Words in the middle of the speaker's face, or all words in one size.

## The pictures

All in `pictures/`, rendered in 3D for this film.

- `corner`: the place, with the back out of focus. `SPOT` in `motion.js` is where the eyes of the speaker are in it. `table` stands in front.
- `map`: the streets, 1240 x 2120, without the line. It goes on past its edges.
- `far`, `sweet`, `small`, `hot`, `fancy`, `late`: the stops, square, one thing on one colour. Each shows its reason: the cup that is too far stands on a mountain. Replace them with photos of yours under the same names.

`WAY` in `motion.js` is the drawing as a list of points on the map, in the order it is walked. For another thing draw its outline as one stroke that begins and ends at home, put its points there, and set `at` of each stop (0 to 1 along the way) in Scenes 3 and 5. The point the line shrinks to is `motion.seat()`.

## The speaker

Scenes 1 and 6 have one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In Scenes 1 and 6:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins.
4. `zoom`, `shiftX` and `shiftY` in the same Part set the picture: the eyes at 0.335 of the width and half the height, the right half free from 0.42 to 0.75 of the height. If you sit in the middle of your picture, zoom to 1.3 and shift by -0.16 of the width.
5. Set each word's `from` to the moment it is said.
6. In Scene 6 set `mug` in `motion.seat()` to the middle and the width of the thing in your hand, and hold it still for the first 0.9.

The video brings its own room, so the corner and the table are not drawn, and the yellow light does not reach the person. Words lie in front of the video. With a cut-out of the speaker as a second video with nothing behind it, draw the largest word in `behind` and the cut-out over it. In Scenes 3 and 5 KAPE walks the map; leave out `motion.walker` for a person, the end of the line is enough. In Scenes 2 to 5 your voice goes on under the pictures: put the video's sound into the Project for the whole film.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: at rest a whole number of screen pixels to one of the art (3 at the table, 4 for the sip), never turned. The lamp lights its hair and the window its left side. `pose` is `[[from, name], ...]`, one pose to each thing it says; the names are at the top of the file. KAPE and its art belong to BrewedOps and are not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who looked for it: it has the thing in its hand in Scene 1 already, walks the map as a small figure, and finds it in Scene 6. It has KAPE's place, size and light, and a new pose on the same Frames. KAPE is drawn in `corner` of `motion.js`: copy that function into a script of your own and draw yours where it calls `kape.draw`. Draw it whole, down to where the picture or the table cuts it off, with both hands to be seen and the light on all of it: a body that goes dark under the chest looks unfinished. `SAY` is the voice: leave it empty, and let the words come at their own times. No pictures of the stops either: draw each as one thing on one strong colour.

## The examples

- `examples/scene-1.html`: the want, five words by size, a sip that does not convince, into the phone.
- `examples/scene-2.html`: a list where everything is the best, and into its first picture.
- `examples/scene-3.html`: six stops, six reasons, one line.
- `examples/scene-4.html`: the folder gets the last one and bursts; two words over all of them.
- `examples/scene-5.html`: the pictures blow away, the way home, and what the way has drawn.
- `examples/scene-6.html`: the line lands on the cup that was there from the start.
