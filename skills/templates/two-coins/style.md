# Two coins

A small story that shows how people decide. Someone with a round head and small black eyes tries something, and we watch the others: a look, a pause, a hand. The viewer understands the idea a moment before the last line names it. One place, one thing on the table that changes, and warm light from one side.

Before any code, write it in six beats: what someone wants, why it does not work, what they try, the first person who reacts, the second, the name of the idea. In each beat one thing can be SEEN that was not there before. If the idea is a claim about people, check that it is true.

**Only a few words from the user.** The idea, who tries what, what the others do. Everything else is drawn.

A Scene loads `kc-parts.js`, `cast.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order, the far ones first.

## Places

`const { at, pick, all, told } = motion.page()`. All places are on a stage: 960 by 540 in 16:9, 540 by 960 in 9:16, 720 by 720 in 1:1. `...at([506, 304, 132, 107], [266, 604, 158, 128], [430, 462, 150, 122])` has a box for each format, x, y, width, height; words have their size as a fifth number. Things keep their shape: the width of their box counts. `all()` is the whole picture, `told()` the place of the told words, `pick(1.5, 1.16, 1.35)` one value for each format.

## Colours

| Use | Colour |
|---|---|
| Room, dark at top and foot | `#221d22`, `#925741`, `#161319` |
| Counter | `#eda96b` to `#7e4437` |
| Light in the window | `#ffde94`, sky `#4a6a82` to `#799fa8` |
| The dark board | `#273632`, frame `#c3875d` |
| The thing that counts | `#ffcc61`, nothing else is as bright |
| Lines | `#100e14`, about 2 wide |
| Words | `#fff3d9` with a dark edge `#1a1018` |

Each person has ONE colour of clothes and keeps it: `#26595b`, `#7d4851`, `#bd7f33`. Skin and hair differ from person to person. Faces are light on the side of the window and dark on the other.

## Type

`Two Coins` (Poppins Bold, in `fonts/`), loaded by `motion.js`, for the told words: size 27 on the stage in 16:9, 33 in 9:16, 31 in 1:1. One row in 16:9 and 1:1, two in 9:16, cut by meaning at the line break in `text`. A full sentence, small letters, with its full stop.

Words that are IN the picture, on the board and the jar, are drawn by hand in slanting capitals: A to Z, 0 to 9 and `$ + - . ! ? / : %`. One word each.

In the user's language. For another script bring a bold round font that has it, and leave the drawn words out.

## Layout

- 16:9: window at the left, the figure in the middle behind the counter, the thing it is about right of it, the board at the right. Counter from y 384, words at y 466 to 510.
- 9:16: laid out for itself. Words at y 150 to 234, never higher than y 144: an app covers that. The head at y 290 to 500, the counter from y 675 down to the lower edge.
- 1:1: the head at y 184 to 376, the counter from y 540, words at y 640.
- The thing that changes has the same place in all Scenes, so that one sees what is new.
- Nearer for a hand and a coin: 1.5 times in 16:9, 1.16 in 9:16, 1.35 in 1:1.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `wall`, `window`, `board`, `counter` | the place | `day`: the light in the window, 0 to 1; `text` on the board |
| `person` | someone, their box is their head | see below |
| `cup` | coffee | |
| `jar` | the glass and what is in it | `text`, `lands`, `coins` |
| `view` | what one sees | `shots: [[second, times larger, x, y], ...]`, cut hard |
| `shade` | darker corners | |
| `told` | the words | |

**A person** has `hairstyle` (`part`, `crop`, `bob`, `bun`, `curl`, `cap`, `helmet`), `hair`, `skin`, `color`, `outfit` (`tee`, `apron`, `shirt`, `hood`, `coat`, `scarf`, `vest`, `tux`, `sailor`, `chef`, `server`), `glasses: true`, `back: true` for one seen from behind.

Their face is a list over time: `mouth` (`smile`, `grin`, `hmm`, `shock`, `flat`, `talk`, `laugh`, `o`), `brow` (-1 worried to 1 raised), `gaze` (-1 left to 1 right), `down` (looks down, 0 to 1), `lid` (0 to 1), `turn` (-1 to 1), `tilt`. `gaze: [[0, -0.2], [0.9, -0.2], [1.2, 0.7]]` looks over at 1.2 s.

**A hand that lets something fall**: `drops: [3.75]` is the second it lands, `grip` the point on the stage the hand goes to. The jar has the same second and the person's id: `coins: [[3.75, 'nico']]`. Seconds before 0 are what lies in it already. `reach: [[0, 1], [0.6, 1], [1.1, 0]]` keeps the hand at `grip` without a coin.

`outside: true` with `walks: true` puts someone behind the window.

Another story needs its own place and thing. Write a function in `motion.js` beside `jar`, with the pen `d`: `d.R` a box, `d.O` an oval, `d.P` an SVG path, `d.L` a line, `d.glow` light, `d.txt` drawn capitals. Dark outline, two or three tones, light from the side of the window.

## Motion

- A person moves a little all the time: the head goes up and down by 3 percent of its size, a blink every 2.3 s.
- First the eyes, then the face, then the hand: 0.3 s between them.
- A hand goes out in 0.34 s, lets go, and is back 0.6 s later. A coin falls for 0.28 s and hops twice.
- Contact before movement. A thing belongs to one hand, or to the table, never to nobody.
- What one sees changes by hard cuts, then comes nearer by 1.6 percent a second. No flight from one place to another.
- No glow around people, no sparks, no coloured words.

## Pace

26 to 32 s. A sentence of 5 to 8 words stays 2.6 to 3.3 s, 0.15 s of nothing before the next one. A coin lands about 0.8 s after its sentence began. The first Frame already has the hand on the thing. The last sentence is the shortest.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: each action is on the word that names it. Leave `told` out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fff3d9", "ground": "#1a1018", "accent": "#ffcc61" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. Glass on wood, a coin, steps, a quiet room.

## Avoid

- Explaining before one has seen it. The name of the idea comes last.
- Two things that change in one shot.
- Light on both sides of a face.
- Faces that only smile: each beat has its own.
- A thing that is at another place after a cut.
- Real people, real shops, brands on cups.
- Numbers or studies nobody checked.

## The examples

One jar for tips, from empty to normal.

- `examples/scene-1.html`: the empty jar is put down; people go past outside.
- `examples/scene-2.html`: an idea, then two coins of his own, seen from near.
- `examples/scene-3.html`: a customer looks at the jar, then adds a coin.
- `examples/scene-4.html`: the next one does too.
- `examples/scene-5.html`: the same coffee, the same service, but it looks normal now.
- `examples/scene-6.html`: the name of the idea.
