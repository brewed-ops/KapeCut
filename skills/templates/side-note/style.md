# Side Note

A calm paper page in two halves. On the left a small, thin stick figure acts out the sentence, quite literally. On the right a large head under a red hat says it, and every word appears as it is heard, one of them in a red box. Dry, kind, a little too true.

Before any code, write the sentences and mark one word in each: the one that hurts. Then ask of each sentence: what would it look like if it were simply true? A gift that ties you up. Work that presses you flat. That is the picture on the left.

**Only a few words from the user.** Take one habit people hide, say it in "If you" sentences, turn it once ("That's not ... That's ..."), and end on one word.

A Scene loads three scripts, in this order: `kc-parts.js`, `figure.js`, `motion.js`. Copy an example and change it.

## Units

1280x720 when the picture lies, 720x1280 when it stands. `const { film } = motion.page()`. The stage is drawn once, in 16:9 units, with the floor at y 656; 9:16 moves it by itself.

## Colours

| Use | Colour |
|---|---|
| Paper | `#ebe7e1` |
| Lines, words | `#1e1c1a` |
| The red: one word, ribbon, hat, stroke | `#d7372c`, on the hat `#dc4437` |
| Cardboard, gifts, doors | `#dccbc1`, `#dec3a2`, `#d8c6b6` |
| What is far away, quiet or not real | `#878178` |
| Heads, sheets, helping hands | `#fdfbfa` |

Red has one job at a time in each half. No other colour, no shadow, no gradient.

## Type

Two typefaces, in `fonts/`, loaded by `motion.js`.

- Headline: `Side Note Big` (Anton), capitals, 72 to 124 units. `motion.head(y, size)` gives the box; two lines at most, the second larger. Only in every third shot.
- Words: `Side Note` (Instrument Sans Bold), 40 units, line height 55, left aligned, at most three lines of about 14 letters. `...motion.said(lines)` gives the place.
- A words Part: `{ lane: 'type', text, hit, from, to, ...said(2), words: [seconds, ...] }`. `words` holds when each word is heard, `hit` the one that gets the red box. Without fitting times the words are spread evenly.

## Layout

- 16:9: the stage from x 76 to 744, words from x 846 at y 160, the head at x 1080. Nothing crosses x 800, not even a gift that is dragged away: it is cut there.
- 9:16: headline at y 136 to 360, floor at y 718, words from y 792 on the left, the head at the right under them.
- A figure is 310 high, a gift 320 wide, a door 428 high. The left half is never full: one figure and one thing.
- Only a thin grey floor line. A room is three lines and a door.

## Motion

- The figure: `figure.person(x, y, size, pose, face, { r, squeeze, ghost })`. Poses in `POSES`: stand, push, up, drop, kneel, long, flat, tied, sure, wave, give, flee, hello. Go from one to the next with `keys(t, [seconds, pose], ...)`, 0.15 to 0.3 s each, then hold still for at least 0.5 s.
- Faces: smile, sad, line, oh, strain. They change at once.
- Things: `things.parcel`, `gift`, `ribbon`, `sheet`, `door`, `room`, `mirror`, `hand`, `burst`, `speed`, `drop`, `ground`.
- A hit: the figure is pressed (`squeeze` [1.5, 0.2]) in 0.1 s, short strokes fly for 0.34 s, then stillness.
- The head on the right moves its mouth with the words, nods on the red one, blinks. `hands: [[from, to, 'left' | 'right' | 'both', 'open' | 'point' | 'fist']]`: one gesture for every second sentence. `brow` from -1 (worried) to 1 (cross).
- A headline is there at once or pops in 0.3 s. The red stroke takes 0.25 s through a word, 0.7 s under it.
- No camera moves. The picture on the left changes by a cut.

## Pace

23 s, 5 Scenes, a new sentence every 1 to 2 s, a new picture every 1.1 to 3.5 s.

1. The habit, twice, each as a thing that happens.
2. It grows until a door is locked.
3. The nice name for it is struck out, the true one stands there.
4. Where it comes from, in one small picture.
5. The answer, one word, held for 1.3 s.

**When the user brings a recording of their voice** it leads: take the time of each word from `.kapecut/film/clips.json` into `words`, and end each picture where the sentence ends. The words on the page are then the captions: switch KapeCut's own off, or, when they are on, leave the words Parts out and keep the head. In `project.json`: `"captions": { "color": "#1e1c1a", "ground": "#ebe7e1", "accent": "#d7372c" }`.

## Avoid

- Two red words in one sentence.
- A picture that shows the mood and not the sentence.
- The head as somebody known, or with a second face beside it.
- Thick bodies, clothes or scenery for the small one.
- Explaining the last word.

## The examples

One thought: why some people never ask for help.

- `examples/scene-1.html`: a hand that is not taken, a gift with a long ribbon.
- `examples/scene-2.html`: the pile, the door.
- `examples/scene-3.html`: one word is struck out, another takes its place.
- `examples/scene-4.html`: the small one and the hand that goes away.
- `examples/scene-5.html`: the mirror, one word.
