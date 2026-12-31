# One pen

A white board and one black pen. People and things grow line by line, as if someone draws while they talk. Then a pointer takes what was drawn: selects it, drags it, pulls it wide. The change is the point of the film. Nothing else is on the board: no ground, no frame, no shadow.

Before any code, find the one move that explains the idea: a thing is taken to someone, made larger, put between two others, joined with a second. Write the film as 4 to 8 short sentences around it. Draw only what that move needs.

**Only a few words from the user.** What is the trouble, who has it, what is moved, what is better after. Ask for nothing else. Use only facts the user gave: no numbers or names of your own.

A Scene loads `kc-parts.js`, then `letters.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order.

## Places

`const { at, go, around, tip, told } = motion.page()`. All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1.

- `...at([170, 143, 278, 223], [130, 1530, 473, 379], [60, 376, 361, 290])`: a box for each format, x, y, width, height. Words have the height of their capitals as a fifth number.
- `go([[0.25, boxA], [1.6, boxB]])`: a way through boxes, in seconds after the Part's own `from`.
- `around(way, late)`: the box of what is selected, wherever that goes. `late` is the `from` of the selection when the thing itself began at 0.
- `tip([x, y], [x, y], [x, y])`: a pointer with its tip at a place.

## Colours

| Use | Colour |
|---|---|
| Board | `#fefefc` |
| Pen | `#161616` |
| Told words | `#565656` |
| Quiet things: a puddle, a brace, grain in wood | `#6d6f70` |
| The one result: a number, a tick, a word | `#b82924` |

Black on white. Red once in a film, at its end. A colour of the user's brand takes the place of the red.

## Type

The letters are lines of the pen too: `letters.js` has them as strokes. No font file is loaded.

- **Told words**: `draw: 'told'`, `...told()`, grey, capitals 26 high in 16:9, 50 in 9:16, 37 in 1:1. One short sentence, in the middle, at the foot in 16:9 and 1:1, above the drawing in 9:16. They stand still: no box, no jumping, no word lit up.
- **Words on the board**: `draw: 'label'`, written by the pen in `pen` seconds. 1 to 3 words or a number, right beside what they name, capitals 24 to 34 high.

In the user's language. The letters are Latin, with accents. Another script is drawn with a font of the computer: look at it before you go on.

## Layout

- Half of the board or more stays empty. At most two people and three things.
- 16:9: a thing at the left, the people at the right, so that a drag has a way of 400 or more. Nothing but told words under y 610.
- 9:16: laid out for itself. The people in the upper half with their feet near y 1250, the thing they need at the foot of the board, and it is dragged UP to them. What comes after is under them. Told words from y 372 to 532, clear of what an app lays over the picture.
- 1:1: as 16:9, but 1.3 times as large, told words at 1140.
- A person is about 230 high in 16:9, 400 in 9:16, 300 in 1:1. The second one a little smaller (`small: true`).
- `motion.js` makes the pen 1.75 times as wide in 9:16 and 1.35 times in 1:1. Do not add to it.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `friend` | a person | `small`, `mood`: -1 sad to 1 glad, `holds`: 0 to 1, one hand up. Each a number, or `[[1, -1], [1.35, 1]]` over time |
| `umbrella`, `plank`, `puddle` | things | the box can be pulled wide, the pen keeps its width |
| `brace` | a brace under a pair | `color` |
| `line` | any line: `ways: [[0, 1], [0.5, 0], [1, 1]]` as fractions of its box | `soft`, `arrow`, `thick`, `color` |
| `label`, `told` | words | |
| `rain` | thin dashes that fall | `dry`: the id of a Part they do not fall under |
| `marquee` | the box a pointer pulls | |
| `select` | a selected thing | `corners: true` for four handles in place of eight |
| `cursor` | the pointer | `way: 'corner'` or `'side'` while it stretches |
| `view` | the piece of the board one sees | told words do not move with it |

`pen: 1.1` on a drawn Part: the pen needs 1.1 s for it, from its `from`. Without `pen` it is already there.

Another thing: add a function to `motion.js` that gives strokes `[{ pts, w, color }]` in the order a hand would draw them, first the outline, then what is inside, and put it in `KINDS` with `thing(...)`. 4 to 9 strokes are enough. Widths come from `PEN`: outline 4.85, thing 4.25, inside 2.9, fine 2.25.

## Motion

- **One pen.** Never two things drawn at the same time, and nothing drawn while the pointer moves. The next Part's `from` is the end of the one before, plus 0.03 to 0.1 s.
- The pen goes 900 to 1400 a second on the plane: an umbrella 1.1 s, a person 0.8 to 0.9, a word 0.3 to 0.5.
- **A drag has four steps**: the pointer comes (0.4 to 0.6 s), the box appears, the thing goes to its new place in 1.1 to 1.4 s with box and pointer, then 0.25 s later the box goes and the thing stays.
- Selected as two, then joined: two boxes for 1.2 s, then one box with eight handles.
- To stretch: the pointer with two heads on a corner, 1.1 s, only the width changes.
- What a move does to people is seen at once: the mouth turns within 0.4 s, a hand comes up in 0.5 s.
- What was drawn stays what it is. Nothing fades in, nothing pops, no thing is taken away and drawn again somewhere else.
- Once, at the end, the board may come nearer: 1.08 times as large, in 0.9 s.

## Pace

15 to 40 s. Scenes are pieces of ONE board: a Scene begins with exactly what the one before ended with, at the same places, so the cut is not seen. An idea that needs another board begins with an empty one, by a hard cut. Something is drawn or moved nearly all the time, with short stops of 0.2 to 0.4 s before a new sentence and 1 s of rest at the end.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: each drawing begins with the word that names it, each drag with its verb. Leave the told words out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#565656", "ground": "#fefefc", "accent": "#b82924" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. A soft tick when something is selected or let go. No scratching pen all along.

## Avoid

- A finished drawing that fades in, slides in or is uncovered.
- Two pens at work at once.
- Shadows, fills, gradients, colour on people, grids, a frame around the board, a hand that holds the pen.
- A pointer that moves without doing anything.
- Pages full of labels. If a thing needs its name to be known, draw it better.
- Faces with more than two eyes and a mouth.
- Logos and faces of real people, unless the user brings their own.

## The examples

One story on one board: two wet friends and one umbrella.

- `examples/scene-1.html`: the pen draws an umbrella and two people. It rains.
- `examples/scene-2.html`: canopy and handle are selected and become one.
- `examples/scene-3.html`: the umbrella is dragged over the second friend, who is glad.
- `examples/scene-4.html`: a corner is pulled out, the first friend takes the handle, then a puddle and a plank are drawn.
- `examples/scene-5.html`: both are dragged off the wet ground, one after the other.
- `examples/scene-6.html`: the board comes nearer, a brace and a red number say how it ended.
