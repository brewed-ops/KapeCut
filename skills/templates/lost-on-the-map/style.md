# Lost on the map

A report from a place that is not there. Something sets off, a red line follows it, and it is gone. The search goes from clue to clue over a dark printed map, faster and faster. Then the camera pulls back, and what everybody walked over is the thing itself.

Before any code, write two sentences: what sets off and where it is lost; and what shape the map turns out to have. The shape is the film. Hide one part of it in the first Scene, in red.

Sizes below are parts of the picture's short side `S`, sizes on the map are parts of the map's width. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The sea, and every dark ground | `#1b1b1b` |
| Land that nobody asks about | `#474747` with stains, borders `#0e0e0e`, 2 px |
| The trail, the first country, the pen | `#e8130f`; words in it `#ff2a22` |
| Clues: slips, the phone, the sheet round the hole | `#f6cf1d` |
| The second country | `#1557ef` |
| Words, dashes, dots | `#f4f3ee` |
| Paper | `#e6e4da` |

Colour is only on what counts now: at most three countries are lit, and each goes out 0.3 after the next is lit. The grey is never pure: `motion.film` prints the whole picture, with halftone dots of 5 px, cloth, stains and 2 px of misregister at the edges.

## Type

`Map Sans` (Archivo, one file with every width) and `Map Serif` (Libre Caslon Italic), both in `fonts/`.

- The headline: `Map Sans` 800, width 62%, capitals, 0.165, tracking -0.01. The second line under it in red at two thirds of the size, set so close that they are one block.
- On the photo sheet: weight 900, width 100%, 0.13 to 0.15.
- The name at the end: weight 900, width 62%, 0.42.
- Slips and lines to things: weight 700 to 800, 0.05 to 0.075, small letters, tracking -0.035.
- Lands: capitals, weight 500, wide apart (0.2 to 0.6 of their size). Seas: `Map Serif`, along the coast, never level.

## Layout

- The headline is centred, 0.23 to 0.47 from the top. Under it stays the map; the thing that travels is between 0.6 and 1.0.
- What a line points at is left of the middle, its words are at the right, on a dark patch so that nothing runs through them.
- The map's names are small and many. They are the second look, and they carry the jokes.
- The last shape fills 0.65 of the width, not more, with map on all sides.

## Motion

- **Camera**: it rushes, then it hangs. A flight of 0.35 to 0.9 (`both`, power 2.6 to 3), then a push of 3% a second. The picture's edge goes soft while it flies: `soft` 5 at rest, 14 to 16 in flight, `bend` 0.03 to 0.2.
- **Trail**: what is done is a red line, what lies ahead is white dots. `motion.trail` with one number for its head.
- **The one that travels**: 0.29 wide, over its own shadow, its nose along the way. `motion.flyer`.
- **Countries**: they flicker on in 3 Frames, then their dashed edge is drawn in 0.4.
- **Headline**: letters come out of a blur in no order, each 0.34, all within 0.6. `motion.title`.
- **Typing**: 0.03 a letter, a block runs ahead. `motion.typed`. Slips unroll in 0.16. `motion.slip`.
- **Gone**: one Frame of the negative, smoke for 1.1, then the pen draws a ring in 0.4. `motion.poof`, `motion.circle`.
- **Photo**: thrown in from the side, it swings from its top edge (9.5 rad/s, gone in 1).
- **The wake**: the eyes open 1.2 after all has come to rest; the shape turns to paper in 0.22 and comes off the map with its shadow. `motion.sleeper`.
- **Blur**: `motion.film` around every Scene; it draws a fast Frame 3 to 14 times, the lens is open for 0.02.

## Pace

26 to 28 s, six Scenes. The stops of the search come 0.95, 0.8, 0.65, 0.5, 0.38, 0.3, 0.26 apart, then "wait" holds for 0.6. The pull back takes 1.15 and then nothing moves for more than a second but one breath. That is the loudest moment, and it is silent.

Cuts hide in one thing that fills the picture: the camera falls off the map and the paper comes up out of the dark in its own shadow, the same way the map goes, and gets its light in the 0.4 s after it lands (`motion.shade`), so that dark never turns to white in a Frame; the pen's ring opens into a hole; the lens dives into the white of the photo and comes back out of the white of the plan, before it is cut open; the yellow phone becomes a yellow country. A dive into something pale or yellow goes through its shadow in the same way: `motion.shade` up to 0.42 before the cut, back to 0 in the 0.5 s after it. The last Scene flies the way of the first one to its end.

## Avoid

- A real map, a real flag, a real case. The places are yours: name them after the subject.
- More than one line of words in flight at the same time.
- A clue without a time or a number.
- A slow, even glide over the map.
- Showing the whole shape, or both its eyes, before the pull back.

## The map

`map.js` holds the lands as rings of points. To give the middle land another shape, draw the outline of the user's product with a rough coast, and put the same kind of rings in `isle`, `provinces`, `outline` and `trail`. `names` is a plain list: text, place, size. Keep one province that is a part of the product anyone knows, and light that one first.

## The actor

The ghost is Wispy. Its pictures in `pictures/` and its shape in `map.js` belong to BrewedOps and are not under the MIT License of the rest: keep them for films about Wispy. For another film make a run of cut-out pictures of the user's own thing (30 pictures, 6 in a row, 320 px each) and give the land that thing's outline. `motion.sleeper` draws the face; leave it out for a thing without one and let the light come on in it instead.

## The examples

- `examples/scene-1.html`: it leaves, the headline, it is gone, the pen marks the place.
- `examples/scene-2.html`: the time on paper, the ring opens, the photo with the question.
- `examples/scene-3.html`: the plan: it is cut open, and what it carries is counted deck by deck.
- `examples/scene-4.html`: the search, eight stops round the coast.
- `examples/scene-5.html`: the pull back, the eyes, it gets up and leaves a hole.
- `examples/scene-6.html`: the first way again, flown to its end, and the name.
