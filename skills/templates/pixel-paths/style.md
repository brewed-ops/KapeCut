# Pixel paths

A small theatre of real pixels, as in an old game. A white figure with a bag walks through whole places: a hall of choices, a street at night, the sea. It says one careless sentence, and the thing it could have had falls to pieces in front of it. Calm, a little sad, with small funny things in it.

Before any code, write the thought in one sentence ("every time you say I don't care, a path is gone"), then two or three places where it happens. Each place has the same three beats: a question, the careless answer in a bubble, the loss that one SEES. The last picture is an open question.

**Only a few words from the user.** The sentence, what it costs, the places. Everything else is drawn.

A Scene loads `kc-parts.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order, the far ones first.

## One grid

All is drawn on ONE small grid and made larger without smoothing: 320 by 180 in 16:9, 180 by 320 in 9:16, 216 by 216 in 1:1. So one pixel of the grid is 6 or 5 pixels of the film, everywhere: figure, house, letter. Never put smooth words, soft light or a photo beside it.

`const { at, move, pick, all, told } = motion.page()`. All places are whole pixels of that grid. `...at([150, 39, 160, 109], [44, 151, 160, 109], [66, 63, 160, 109])` has a box for each format, x, y, width, height. Things have one size: only their x and y count. `all()` is the whole picture, `told()` the place of the told words, `pick(32, 60, 44)` one value for each format, `...move(a, b, 0, 1)` a way between two boxes.

## Colours

| Use | Colour |
|---|---|
| Dark edge, plates of bubbles, the void | `#080e1c` |
| The figure | `#ffffff`, its far arm and leg `#c7cbd2` |
| Told words | `#fff0cc`; once, for the hardest word, `#71c4c0` |
| Choices, one each | `#ecb45a`, `#71c4c0`, `#b29bc3` |
| Hall and office | `#251f3a` to `#625267`, floor `#201c33` |
| Night street | `#14222f` to `#4a474e`, shop `#b78b5f`, `#a74b3a` |
| Sea in the evening | `#4a4a64` to `#c5b58d`, water `#3b6b7b`, sand `#cdb78a` |

Each place has its own colours, all of them a little grey. The white figure is the lightest thing in every place, then what it can lose. A sky goes from one colour to the other by a dot pattern of 4 by 4, never by a smooth fade.

## Type

The letters are in `motion.js`, seven pixels high, capitals only: A to Z, 0 to 9 and the usual marks. There is no font file.

- **Told words**: `draw: 'told'`, one row in 16:9, up to three in 9:16. A dark shadow of one pixel at the right and below. They follow the voice in short pieces: "Every time you say," then "a path in your life".
- **What the figure says**: `draw: 'bubble'`, a dark plate with one coloured row on top, near its head. At most four words in one bubble, never the told words again.
- **Signs**: `sign` of `shop` and `exit`, `letter` of a shelf. A few letters.

A letter that is not there, as in other scripts or with accents, shows as "?". Add it to `LETTERS`: seven rows of 0 and 1.

## Layout

- 16:9: feet at y 148, a dark floor or road below, told words at y 165 on it.
- 9:16: laid out for itself. Told words at y 58, never higher than y 48: an app covers that. The place fills the picture, the figure's feet at y 230 to 270, floor or road to the lower edge.
- 1:1: feet at y 166 to 176, told words at y 194 to 212.
- Three depths: sky or wall, then houses or hills, then the figure and its things. What it can lose is always in the same picture as the figure.
- Nearer: `view` shows a part of the grid at twice its size: 160 by 90, 90 by 160 or 108 by 108. Only 2 times, so that pixels stay square. Words come after `view` in the list and keep their size.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `hall`, `street`, `sea`, `waves`, `office` | whole places | `floor`, `ground` or `sea`: how high |
| `figure` | the figure | see below |
| `shelf` | a choice | `item`: `bowl`, `beach`, `tower`; `letter`; `breaks` |
| `shop`, `cup`, `stool`, `ground`, `hat` | things of the street | `sign`, `cracks` |
| `bank`, `bridge`, `island`, `umbrella`, `suitcase`, `gull`, `void` | things at the sea | `pull` and `into`: when and where the void takes it |
| `desk`, `exit`, `clock`, `cabinet`, `night` | things of the office | `sign`, `fast` |
| `pointer`, `letter` | an arrow that jumps, a letter that falls | `steps`, `way` |
| `told`, `bubble` | words | `tail` |
| `view` | nearer | |

**The figure**: `act: [[0, 'idle'], [1.2, 'shrug']]` with `idle`, `reach`, `show`, `shield`, `shrug`, `map`, `sad`, `point`, `hip`, `stir`, `lap`. `mood`: `neutral`, `happy`, `shock`, `sad`. `way: [[0, -43], [1.1, 0]]`: pixels from its place; it walks while that changes. `holds`: `sticks`, `map`, `paper`. `cook: true` gives it a hat and an apron. `look: -1` to the left.

**To pieces**: any Part with `shatters: 1` falls into squares of 4 by 4 at that second of its own. Give the same second to all that goes with it, and let ONE thing stay in the air a little longer, like the hat.

Another story needs its own place. Write a function in `motion.js` beside `street`, with `box`, `line`, `shapeOf`, `oval` and `fade`: whole pixels, two or three tones for each thing, a dark edge around what is near, none around what is far. At least four things that tell what place it is.

## Motion

- The figure walks 35 to 40 pixels a second, its feet stay where they stand. An arm takes 0.22 s to its new place.
- Things move in whole pixels. Steam, fire, stars, water and gulls are never still: small, 1 to 3 pixels.
- A shelf comes up in 0.5 s. A bubble is there at once and goes at once.
- To pieces: 1.15 s. Cracks 0.1 s to 0.9 s before it.
- After a loss the place is empty and nearly still for a second. The figure keeps the hand where it was.
- Hard cuts between places. No turning, no smooth zoom, no glow.

## Pace

18 to 24 s, three places. The figure moves in the first Frame, the first words are there at 0.3 s. For each place: 1 to 1.7 s the question, 0.7 to 1.5 s the bubble, 2 to 3 s the loss, 1 to 2 s what is left. Told words stay 1 to 2.6 s and change with the voice.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: each loss is on the word that names it. Leave `told` out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fff0cc", "ground": "#080e1c", "accent": "#71c4c0" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. Soft steps, a crack, falling small stones, then nothing for a second.

## Avoid

- Two sizes of pixels in one picture, except `view` over all of it.
- Smooth lines, soft shadows, round corners, letters of a normal font.
- An empty dark room with the figure in the middle of it.
- The told words in the bubble too.
- Real shops, brands or game characters.
- Bright pure colours. All but the figure is a little grey.
- A lesson at the end. The question stays open.

## The examples

- `examples/scene-1.html`: the hall with three choices; "I don't care", and B falls to pieces.
- `examples/scene-2.html`: the street at night, the noodle shop, "Whatever."
- `examples/scene-3.html`: nearer: the shop falls to pieces, the hat stays longest.
- `examples/scene-4.html`: the street without it.
- `examples/scene-5.html`: the sea, the road to the island, and the void that takes it.
- `examples/scene-6.html`: the waves go flat.
- `examples/scene-7.html`: the office, the way out, the open question.
