# One dot

One bright dot runs through an almost empty picture and writes the film. A small actor wants it. The harder it is chased, the faster it goes; when the actor gives up, the dot comes back by itself and lights it up from inside.

Before any code, write in one sentence what the dot is in this film (an idea, a customer, a good night's sleep), what chasing it looks like, and what makes it come back. The dot is always the same one: it hops over words, sits on a row, runs a line, ends a sentence. There is never a second one, but for its dark twin: the full stop that swallows the day.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The page by day | `#dddbde`, 26% whiter in the middle, 9% darker at the corners |
| Words on it | `#0c0f0d` |
| Rows that are not in front | `#a9a7ab`, and out of focus |
| The dot, and nothing else that stands still | `#6fd644` |
| The night | `#050806` |
| Words at night | `#eef3ea`, only as bright as the light that reaches them |

A new word starts in the dot's colour and turns to ink in 0.26: the dot has touched it. By night all light comes from the dot. There is no other light and no other colour.

## Type

`Dot Sans` (Figtree, in `fonts/`), loaded by `motion.js`. Weight 700, tracking -0.035 of the size. Its full stops and the dots on its i are round: keep a face that has those.

- The first line: 0.094, one line, and the camera close on it, so it is read word by word.
- Rows on the drum: 0.185. A sentence in four lines: 0.152, lines 0.215 apart, left aligned 0.08 from the edge.
- Two words that stop everything: 0.21. The name: 0.32, with the dot as its full stop. The line under it: 0.058.

At most 21 letters in a line. Never more than one thought in the picture.

## Layout

- More than half of the picture is empty. The words stand near the middle, the actor 0.19 to 0.3 wide.
- The dot is 0.02 to 0.036 from its middle to its edge. It is the brightest thing in every Frame, so the eye goes there first: put nothing else near it that shines.
- The ground is a soft shadow under whoever stands on it, no line.
- Keep words and faces between 0.22 and 1.4 from the top, clear of what a platform lays over the picture.

## Motion

- **The dot flies**, it never slides: clean throws of 0.23 from word to word, 0.075 to 0.095 high, flat by 0.45 when it touches, stretched along its way. `motion.throws`.
- **Called up**: a word rises 0.45 of its size out of a blur in 0.42, `1 - (1 - x) ** 4`, seen after 0.14, ink after 0.33. It starts 0.1 before the dot comes down on it, so they meet, and the letters under the dot give way by 0.012. `motion.called`. Words leave the same way, up and into a blur in 0.2, last line first. `motion.sent`.
- **Here I am**: twelve short strokes fly 5.6 dots wide in 0.42 and thin out. Only for the dot's first and last word. `motion.tick`.
- **The drum**: rows 25 degrees apart on a drum of 0.52. The front one is sharp, the others grey and blurred. Each landing turns it by one row (spring 330 to 750), the row tilts 5 degrees where it is hit, and the dot's colour runs through its letters. Landings come 0.65, 0.55, 0.45, 0.35 ... 0.18 apart, until the actor slips and goes round with it. `motion.drum`.
- **The run**: the dot writes a line in 0.86, the next in 0.68, 0.5, 0.38, then laps of 0.27 down to 0.15. The actor follows 0.34 to 0.24 behind and shoulders the letters apart, 0.13 up and 0.085 down in turn; they swing back when it is gone. The lines lean by 0.16 with the speed.
- **The full stop**: it drops in 0.22, then swells in three beats 0.44 apart (0.075, 0.17, 0.42), shoves the words out of the picture and is the night 0.36 after the last.
- **The light**: `motion.lit` draws a thing only as bright as the light on it; `motion.lantern` puts the light inside the actor. It comes up on a slow spring (120, 9) that goes past 1 once.
- **Morning**: the dot crouches, then the page opens from it in 0.62, slow first (`x ** 2.4`), and what was pale is ink. It opens in first light, grey, and gets its full light in the 0.3 s after: dark never turns to white at once.
- **Camera**: 1.8 close on the first word, back to 1.08 as the dot falls. After that no more than 14%, and a knock of 0.004 to 0.03 for a hit.
- **Blur**: `motion.film` around every Scene draws a fast Frame up to 32 times and averages. The lens is open for 0.02.

## Pace

27 to 29 s, six Scenes. It speeds up for 13 s, stops against the edge of the picture, and then slows right down: 0.9 s of dark in which only a breath moves. That stillness is what the light needs. The light comes at about 22 s.

Every cut is a way through the edge: out at the top and up into the next Scene from below; out on the right and in again on the left; or the full stop, that takes the whole picture. The last Frame is the page of the first one, with the name on it.

## Avoid

- A second dot, sparkles, a glow by day.
- The dot at rest for more than 0.7 before the end. It is restless until it is wanted less.
- An actor that catches it by being quick. It never does.
- A word that comes in without the dot, but for the two that stop everything.
- Filling the empty part of the picture.

## The actor

`wispy.js` draws Wispy, a small ghost, from its Part: place, size and turn. Its poses, paws, look and mouth are listed at the top of the file. Wispy belongs to BrewedOps and is not under the MIT License of the rest: keep it for films about Wispy. For another film use the user's own product: anything with a top the dot can sit on and an inside that can light up, a cup, a lamp, a phone, a house. `motion.hops` gives its feet (`x`, `y`, `r`, `sx`, `sy`), `motion.lit` its light.

## The examples

- `examples/scene-1.html`: the dot calls up a line word by word and lands on somebody's head.
- `examples/scene-2.html`: the list on the drum. Its rows are the lines of one Part's text; the last one comes round again and again.
- `examples/scene-3.html`: four lines, each written by the dot and run through by the actor, then the edge of the picture.
- `examples/scene-4.html`: two words, and the full stop that grows into the night.
- `examples/scene-5.html`: the dark, the dot comes back, the light.
- `examples/scene-6.html`: the name by lantern light, the dot as its full stop, morning.
