# Crayon notes

White paper, a thin black pen, a stick figure with two hairs, and a few things in crayon. Each shot shows one short thought: a title in handwriting, the figure or a thing, and the told words under it. Most of the paper stays empty.

Before any code, write the film as 5 to 8 short sentences that a person would say to one friend. Then for each: what does the viewer have to SEE change? A thing is struck out, an idea moves along an arrow, a pencil fills a page. Take the picture that shows the change, not one that only names the subject.

**Only a few words from the user.** Start with the problem or wish of the viewer, say what is not needed, then the two or three things that are, and end with the result on a screen. Use only facts the user gave: no numbers, prices or names of your own.

A Scene loads `kc-parts.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order.

## Places

`const { at, move, told } = motion.page()`. All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. `at` takes one box for each format, in that order: `...at([95, 96, 620, 70, 58], [142, 330, 996, 106, 88], [95, 90, 1090, 90, 74])` is x, y, width, height and size of the letters. For a picture leave the height out and give its name last: `...at([416, 340, 132], [720, 850, 330], [150, 770, 250], 'camera')`.

## Colours

| Use | Colour |
|---|---|
| Paper | `#fdfdfc`, with a grid of 64 that one hardly sees |
| Pen, titles | `#171717` |
| Told words, small names | `#595f5a` |
| The loud line: struck out, underlined, the second row of a title | `#ec4338` |
| Crayon | `#f0c75a` yellow, `#a9cddd` blue, `#ec4338` red, `#3fa36c` green |

Black and white first. At most three crayon colours in a shot, and the figure has none. A colour of the user's brand takes the place of the red, in all Scenes.

## Type

`Crayon Hand` (Comic Neue, in `fonts/`), loaded by `motion.js`.

- **Title**: `draw: 'title'`, bold capitals, 54 to 62 on the plane in 16:9, 88 in 9:16, 74 to 80 in 1:1. 1 to 5 words with a full stop. Two rows at most, the second may be red. Upper left.
- **Told words**: `draw: 'words'`, `...told()`, regular, grey, in the middle. One line, in 9:16 two at most. They stand still: no box, no jumping, no word lit up. Cut them where a speaker breathes, never between a number and its noun.
- **Small names** under a thing: `draw: 'words'` 24 to 30, in 9:16 52 to 62.
- **On a note**: `text` in the Part of the note, 1 to 3 words.

In the user's language. The font has Latin letters only: for another script bring a round handwriting font that has it.

## Layout

- 16:9: title upper left from x 95, y 96. The figure at the right or lower left, 280 to 460 high. Things 120 to 200 wide between. Nothing but told words under y 590.
- 9:16: title at y 330, told words right under it at y 565, things from 780 to 1200, the figure large under them down to about 2200. All words between y 341 and 1480 and x 142 and 1138, except names inside a drawn frame.
- 1:1: title at y 90, figure and things from 300 to 1130, told words at 1165.
- Half of the paper or more is empty. One figure, one or two things, one title.
- A figure that sits has a table line under its arms (`draw: 'line'`, `thick: 2.4`).
- The arrow ends 20 to 40 before the thing it points to, and never crosses a face.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `title`, `words` | handwriting | `middle: true` or `left: true` for the other side |
| `art` | a picture: `art: 'panic'`, `'thinking'`, `'typing'` (the figure), `'bulb'`, `'note'`, `'script-page'`, `'camera'`, `'clapper'`, `'calendar'` | `text` on the note, `turn` in degrees, up to 4 |
| `desk` | the figure at its laptop, with the table | box 878 to 468 |
| `screen` | a crayon screen with a play sign, for any channel or app | `color` |
| `frame` | a sheet or a player | `bar: [1.5, 2.95]`: when its red line runs |
| `line` | underline, strike, table | `ways: [[0, 1], [1, 0]]` slanting, `over` seconds, `thick` |
| `arrow` | an arrow in a bow | `over`, `down: true` in 9:16 |
| `pencil` | three lines that a pencil writes | `over` |
| `pointer` | a mouse pointer | |

Another thing: add a drawing to `KINDS` in `motion.js` with `ink` (a pen line), `fill` and `crayon` (its light strokes), outline 3 to 3.6 wide, or a picture with a clear ground in `art/` and its size in `ART`. Another pose of the figure is a picture too: round head, two hairs, long thin arms, black oval eyes near each other, brows and mouth that can be read when it is small.

## Motion

- **The words lead.** Each thing comes at the word that names it, within 0.1 s, never all in the first half second. What is there from the start of a sentence is there at the cut.
- `ease: 'pop'`: a card comes up from 0.58 of its size, past it to 1.07 and back in 0.42 s. For things that come in during a shot. `ease: 'calm'` only fades in, 0.3 s. No `ease`: it is there at the cut.
- Lines draw themselves: a strike 0.25 s, an underline 0.35 s, an arrow 0.4 to 0.5 s.
- One underline in every two or three shots, not in each.
- A thing that goes on into the next thought stays and moves: `...move(small, large, 1.5, 1.8)`. A note that grows, a note that flies along the arrow in 0.65 s.
- Another one in the same place: the old one `fades: 0.15`, the new one comes 0.12 before its end.
- The figure keeps its place and its pose; `motion.js` lets it breathe. It does not walk or wave. Another feeling is another shot.
- No moving camera and no zoom over the whole paper.

## Pace

16 to 30 s, 6 to 10 shots of 1.8 to 3.4 s, hard cuts between them. In a shot something new happens at least every 2 s, and the last 0.4 s are still so that it can be read. About 60 percent of the time the figure is seen, the rest is things alone. The fastest shot is the second, the longest the last.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: one shot for each sentence, cuts in the pauses, each `from` at the second its word is said. Leave the told words out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#595f5a", "ground": "#fdfdfc", "accent": "#ec4338" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. Pencil, paper and a soft tick, quieter than the voice.

## Avoid

- Shadows, gradients, 3D, grey boxes, rounded cards in rows, icons of a set.
- A shot that is a list. Three points are three moments, not three rows at once.
- Titles that say word for word what is told: the title is its shortest form.
- The same pose twice in a row, or a worried face all along.
- Logos and faces of real people or companies, unless the user brings their own.
- A tick, star or arrow typed as a letter: draw it.

## The examples

One story: how a channel is made without a face.

- `examples/scene-1.html`: the wish. A camera comes and is struck out.
- `examples/scene-2.html`: the figure at its desk, an arrow from the idea.
- `examples/scene-3.html`: two things that are not needed, one after the other in one place.
- `examples/scene-4.html`: one note through two titles: it comes near, a pencil writes on it.
- `examples/scene-5.html`: a page with three steps, one after the other.
- `examples/scene-6.html`: the note flies into the player, the player runs.
