# Lights out

A notice that an old television shows at night. White figures without a face, grey furniture, black all around, and a calm line of white capitals under each picture. It tells what to do, in order, and never raises its voice. That calm makes it a little eerie, and it works as well for real advice as for a made-up story.

Before any code, write the lines: when it happens, what to do first, two or three rules with a reason, the line that ends it. Each line has at most eight words and ONE picture that shows it. If a rule is about health or safety and is meant to be true, check it first; if it is made up, say so in the small name at the upper right.

**Only a few words from the user.** The situation, the rules, the last line. Everything else is drawn.

A Scene loads `kc-parts.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order and then puts the light of the tube over all of it.

## Places

`const { at, move, told } = motion.page()`. All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. `...at([735, 236, 134, 264], [680, 1010, 390, 767], [740, 480, 230, 452])` has a box for each format, x, y, width, height; words have their size as a fifth number. Things keep their shape: only the width of their box counts, the height follows.

`...move(a, b, 2.1, 3)` goes from one box to another between two seconds after the Part's own `from`. `...told()` is the place of the told line in every format.

## Colours

| Use | Colour |
|---|---|
| Ground, all of it | `#030506` |
| The figure, the thing the line is about, words | `#ffffff` |
| Furniture, walls, the side without light | `#bac5c8` |
| Names, frames, clock marks | `#9aa2a6` |
| Roofs, a lamp that is off | `#56666e` |
| What is far away, the small names at the top | `#3a4044` |
| NO, the line under a rule, the recording dot | `#f0333f` |

The eye goes to what is white. So only one thing beside the figure is white. Red is at one place in a Scene, never on words, never on a figure.

## Type

`Night Signal` (Inter ExtraBold, in `fonts/`), loaded by `motion.js`, all capitals.

- **The told line**: `draw: 'told'`, size 34 on the plane in 16:9, 68 in 9:16, 50 in 1:1. One row, at most two in 9:16. It has a full stop.
- **A title**: `draw: 'title'`, size 84 for a rule's word, its number under it in `#9aa2a6`.
- **Names**: `draw: 'name'`, size 13 to 18, 26 or more in 9:16. The series at the upper left, the page at the upper right.

In the user's language. For another script bring a heavy plain font that has it.

## Layout

- 16:9: the picture in the middle between y 90 and 560, the told line at y 610 to 672. Much black at both sides.
- 9:16: laid out for itself. The told line ABOVE the picture at y 372, then the picture, much larger, down to about y 1900. Never words higher than y 341: an app covers that.
- 1:1: the picture between y 150 and 1060, the told line at y 1130.
- Things stand on one thin floor line (`ground`). Nothing floats, except what hangs on a wall.
- A frame (`frame`) is a picture in the picture: a camera, a plan of a room. One at most.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `told`, `title`, `name` | words | `left`, `right`, `opens`: uncovered from the left in that many seconds |
| `house` | a house, `far` for one behind | `lit` |
| `seated`, `facing`, `standing` | the figure: on a chair from the side, on a chair from the front, on its feet | `standing` has `arm` and `step` |
| `lamp`, `candle`, `torch` | lights | `lit`; `candle` has `out`, the second it goes out |
| `fridge`, `sofa`, `door`, `window`, `clock`, `moon`, `stars` | things | `fridge` has `open`; `clock` has `hour` and `minutes` |
| `frame` | the thin frame | `cam`, `clock`: a camera's name and the time it began |
| `cone` | light or sight, its tip at the top | `over` |
| `no` | the red ring and its bar | |
| `line` | a line or an arrow | `over`, `arrow` |
| `ground` | the floor | |

`lit` is 0 or 1, or `[[0, 1], [1.2, 0]]`: it goes off at 1.2 s, with a short flutter. `arm`, `step`, `open` and `minutes` are such lists too, and go smoothly from one number to the next.

Another story needs its own things. Write a function in `motion.js` beside `fridge`, with `painter`: flat shapes, two tones (white where light falls, `#bac5c8` on the other side), round ends, no outline. Where a white arm lies on a white body it has a dark gap of 1.6 around it.

## Motion

- Almost all is still. One thing in a picture moves, on the word that names it.
- Lights go off and on as a tube does: 0.19 s of flutter, then steady.
- The red ring draws itself in 0.32 s, its bar in 0.16 s after it.
- An arm goes out in 0.4 s, stays a second, comes back in 0.35 s. A few steps take 0.9 s.
- Words are there at once. Only a title is uncovered, in 0.25 s.
- A cut: for two Frames the picture is 4, then 2 to the side. `motion.draw` does it.
- No camera, no zoom, no shaking, no noise that covers the picture.

## Pace

20 to 26 s in 6 or 7 Scenes of 3.4 to 5.2 s. A line stays 2.2 to 3.4 s, with 0.1 s of nothing between two lines. The first line is there in the first Frame. The last picture is the first one again, with what has changed.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json` and put each picture on the word that names it. Leave `told` out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#030506", "accent": "#ffffff" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. A low hum, a switch, one dull stroke for NO.

## Avoid

- A face, hair or clothes on the figure.
- Fright: no screams, no blood, no sudden loud picture.
- More than one red thing, or red words.
- Grey words on grey, thin type, small type in 9:16.
- Strong stripes, rolling pictures, flicker over the whole screen.
- Rules nobody checked, told as if they were true.
- Real broadcasters, their signs or their jingles.

## The examples

One night without power.

- `examples/scene-1.html`: three houses, the lights go off one after the other.
- `examples/scene-2.html`: the figure in its chair, the lamp goes off.
- `examples/scene-3.html`: rule 1, a candle and the red sign.
- `examples/scene-4.html`: a camera in the kitchen, a hand at the fridge, a number.
- `examples/scene-5.html`: a plan of the room and the light of a torch in it.
- `examples/scene-6.html`: the houses again, the lights come back.
