# Red thread

A thought at night, told in still lifes. Each picture is one real thing in the dark with one lamp on it, and one red thread leads from thing to thing. The thread is the worry: it hurries the eye from word to word, winds round what it finds, gets tighter, and becomes a knot. Then somebody at its end pulls.

Before any code, write two sentences: what the thread is in this film, and who pulls it out. Then list the things it visits. If the thread could be left out and the film still worked, it is only a decoration: start again.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The dark: more than half of every picture | `#0a0504`, never flat black in the lamp's reach |
| The lamp | warm, `#ffb07a`, from one side; what it does not reach is lost |
| The words | `#f1f08c`, with a ghost of `#7fae2c` 0.05 of their size to the left |
| The word on the wall | `#a9bd3c`, paint that takes the lamp's light |
| The thread | `#ff3a1c`, its core nearly white, and it throws its light on what it passes |
| The fear, as heat | cream, coral, red, night: near is hot |
| The word in the heat | `#5a5560`, cold |

A second lamp from behind may be blue `#5a6cff`, at a third of the first one's strength. No other colour. The thread is the only thing that is red and sharp at once.

How dark, measured on the examples, of 255: outside the heat, half of each picture is under 28, in most Scenes under 16, while the brightest tenth is over 80, mostly over 130. So the wall is black 0.5 from the lamp, never an even brown, and a painted word loses its light with it.

## Type

`Thread` (League Gothic, in `fonts/`), loaded by `motion.js`. Capitals only.

- A small word: 0.08 to 0.13, its normal width, set far from its neighbour: the gap is as wide as a short word. The thread needs that room.
- The big word: 0.6 to 0.95, narrow (`fontStretch` condensed), one to a Scene. It is never laid over the picture. It is on a screen, painted on the wall behind things, or cold in the heat.
- On the taut thread: 0.13, standing on it.
- At most 5 small words and one big word in a Scene. No sentence in small letters anywhere.

## Layout

- One thing in each picture, 0.5 to 0.8 high, and never two at the same height in a row.
- The small words stand on one line, a third from the top or on the thread, and go round the thing: some left of it, some right.
- The big word passes behind the thing. A third of a letter may be hidden, never a whole one.
- No word starts nearer to an edge of the picture than 0.09, and none touches the thing: 0.05 of dark stay between them.
- The thread comes in where it left the last picture. Work out that point first; the words follow from it.

## Motion

- **Camera**: it arrives. In the first 0.9 of a Scene it goes most of its way (0.78 to 1 in size, ease out 5), then it only just moves. `motion.arrive`. Near things move more than far ones: `shift` of 0.012 to 0.03 with the plate's `dep`.
- **Lamp**: it comes on from a point, in 0.2 to 0.4, and grows. `lamp: [x, y, reach]`.
- **Small words**: a block of light for 2 Frames, then the word. 0.13 to 0.25 apart. `motion.word`.
- **Big word**: strokes of each letter come up in five pieces, 0.03 to 0.075 from letter to letter. `motion.wall`, `motion.screen`.
- **Thread**: head and tail are two numbers, so it is a runner and not a drawn line. 0.35 to 0.5 from word to word, a short stop at each. A small tremble. `motion.thread` and `motion.lights` with the same numbers, so that its light goes with it.
- **Knot**: one line over and over the same place, 0.1 to 0.3 in radius. It grows as it is thought about. `motion.knot`.
- **Pull**: two short ones that fail and give a little back, then the one that works: 0.14 for the whole tangle. The thread rings like a string (46 rad/s, gone in 0.9), and what stands on it rides that.
- **Fall**: when the thread goes, the words drop, those near the hand first.
- **Blur**: `motion.film` around every Scene. It draws a fast Frame 3 to 12 times; the lens is open for 0.018.

## Pace

21 to 25 s, six Scenes of 3 to 5. Each of the first ones is two shots: a warm still life of 2.4 to 2.8, then the same dread as heat for 0.6 to 0.7, with no word in it. The heat Scene is the longest of the dark ones and ends with the lamp going out. The pull is at about 0.6 of the film, with 0.6 of near stillness after the thread has come taut.

The cuts are hard. What joins them is the thread: it leaves at a point and comes back in at the same point, on the same way. The last Scene is the first one again, in the same place, with one thing different.

## Avoid

- A thread that wanders without a reason: it always goes to the next word or the next thing.
- A loose end: a curl or a hook of thread in the empty dark reads as a mistake. Where the film ends it lies under the last word, or round it, and both its ends are on something or outside the picture.
- A thing lit from the front, or a picture where all can be seen.
- Two big words in one Scene, or a big word flat on top of the picture.
- Words that fade or slide. They are switched on.
- A bright Scene. The calm at the end is warm and small, not white.
- A happy face before the pull.

## The plates

A plate is one still life kept as five pictures in `plates/`: `key` (what the lamp lights), `rim` (a second light from behind), `alb` (own colours), `nrm` (which way each point faces), `dep` (near is white). `motion.lit` puts them together while the lamp, the camera and the thread move. They come out of any 3D program: the same picture once with each light alone, and the three data passes.

With neither 3D nor photos: build each thing from plain solids (boxes, rounds, a turned shape) in a small shader of your own, and draw the five pictures from it once, when the Scene loads. Real folds, wood and paper come from a fine unevenness in `nrm`. Keep the room out of it: one thing, a piece of table, the dark.

With only photos: give each one as `key`, dark and with one lamp in it. Then the lamp still grows, the thread still glows on it and the word still goes over it, but not behind the thing. A rough `dep`, painted by hand in greys, brings that back too, and gives the heat.

`plates/pull-*.webp`, `plates/leap-*.webp` (the same run, with more room round it for the jump) and `plates/end-*.webp` are short runs of pictures, for the one who acts. `motion.run` shows them.

## The actor

The ghost in the plates is Wispy. It belongs to BrewedOps and is not under the MIT License of the rest: keep these plates for films about Wispy. For another film, make plates of the user's own things, and let the user's product be what pulls the thread out: a hand, a phone, a tool. It needs two things: something to hold the thread with, and a moment of effort before it gives.

## The examples

- `examples/scene-1.html`: the desk. Words go round the lamp, the big word is on the screen, the thread runs into it; then the heat.
- `examples/scene-2.html`: the hourglass. The big word is painted on the wall behind it, and the thread winds round its neck.
- `examples/scene-3.html`: the crowd. The only light is on the one nobody sees.
- `examples/scene-4.html`: the fear as heat. The head stands in the O of the big word, and the knot grows in it.
- `examples/scene-5.html`: the pull. Three tries, one line, and the words stand on it.
- `examples/scene-6.html`: the desk again. Two words, one key pressed, and the name with the thread tied to it.
