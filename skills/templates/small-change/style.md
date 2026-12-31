# Small Change

A money idea told as one small deal. Round heads, thin arms, warm flat colours, a beach at sundown. Somebody earns a dollar, does the sum, and finds a better way. The price is always in the picture, on a tag, in a hand or on a coin.

Before any code, write the deal in one line: who pays whom, how much, for what. Then what changes, and who gains or loses by it. **Check the sum**, and take every price from that one list.

**Only a few words from the user.** Turn their subject into two people and one thing they trade. Made up numbers are fine if nobody could take them for facts.

A Scene loads four scripts, in this order: `kc-parts.js`, `people.js`, `motion.js`, `places.js`. Copy an example and change it.

## Units

960x540 when the picture lies. 9:16 sees x 210 to 750 and y -210 to 750 of the same place: more sky, more ground. `const { a, tall, film } = motion.page()`, then `const set = places()`. `a` is the painter: `f` a shape, `l` a line, `o` an oval, `b` a box, `txt` words, `at(x, y, size, degrees, draw)`. Its colours are hex without the `#`.

## Colours

| Use | Colour |
|---|---|
| Sky, from top to water | `#7f7488`, `#c18374`, `#dfa170` |
| Sun | `#fcdf9e` |
| Water | `#4f7375` |
| Sand, dry and wet | `#ebc986`, `#cd9a68` |
| Rust: the hero | `#a5472f`, hat `#c48432` |
| Navy: those with money | `#3d4664` |
| Paper of tags and notes | `#f4e4c5` |
| Lines | `#151315`, words `#231e23` |
| Captions | `#fffdf9` |

Flat fills. One shadow on the side away from the light, one thin line round everything, 1 to 2 units.

## Type

Two faces in `fonts/`, both loaded by `motion.js`.

- `Small Change` (Comic Neue): captions, notes, bubbles. A caption is a Part `{ lane: 'type', text, from, to, ...told(), color: '#fffdf9' }`: 33 units high with a dark edge, one line, low in the middle; 30 units in 9:16, a line break for more than 30 letters.
- `Small Change Loud` (Poppins, leaning): prices and signs. `motion.tag(x, y, '$0.40', size, degrees)`.
- A caption is one plain sentence of 3 to 8 words. A bubble says less than the caption: "40¢ each."

## The cast

`book.person(name, x, y, size, pose)`: x, y is the middle of the head. `motion.sit(x, y, size, [x, y, size])` gives a Part its box, the list is for 9:16, and `motion.who(part)` reads it back.

- `CAST` in `people.js` has `nico`, `mayor`, `maya`, `clerk`, `baker`. A new one is a line: `hair` (bob, tail, wave, beanie, bun), `hairs`, `skin`, `cloth`, `wear` (suit, coat, apron), `glasses`, `sash`.
- `pose`: `side` -1 looks left, `lean` in degrees, `hands: { right, left }` as points of the picture, `ground` for legs, and the face `m`: `smile` and `brow` -1 to 1, `look`, `talk`, `blink`, `tilt`.
- `book.firm(...)`: a company is somebody with a white head and its product on it, made up, never a real logo.
- A hand and what it holds use the same point in every Frame.

## Layout

- One place, one deal in each picture. People from the chest up behind a counter, or whole on the sand.
- Buyer and seller face each other, and the money goes through the middle.
- Tags and clocks stand in the free part of the sky, 140 to 180 units wide.
- Two ways to do it: split the picture, side by side; in 9:16 one above the other.
- The lowest fifth belongs to the captions.
- 9:16: heads 80 units from the edge, tags above the heads.

## Motion

- `book.e(t, from, to)` for every move, soft at both ends: 0.3 s for an arm, 0.35 s for money that changes hands.
- Tags, notes and clocks land with `book.pop` in 0.3 s, a little too large, then still.
- Many things arrive one by one: ten crates in 1.4 s, each with a small squash.
- A bubble is written letter by letter, 0.045 s each.
- Eyes find the idea first, then the brow goes up, then three small strokes beside the head.
- The camera goes in by 3 in 100 over a shot, no more.

## Pace

About 21 s, 5 Scenes, a cut every 1.4 to 3 s.

1. The first deal, whole: the thing, the hand, the coin.
2. What it costs in time or trouble. Then a look at something else.
3. The other price.
4. Both ways side by side.
5. The order, the load, the sum. End on the money, not on a lesson.

**When the user brings a recording of their voice** it leads: one caption for each sentence of `says` in `.kapecut/film/clips.json`, a cut in each pause, and a price lands on the word that says it. Leave the captions out then: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fffdf9", "ground": "#291e23", "accent": "#e5a94e" }`.

## Avoid

- A chart where a pile, a tag or a truck says it.
- A total nobody has seen being made.
- Real companies, logos, coins of a real country drawn in detail.
- More than two prices in one picture.
- White or black grounds, gradients on people, thick lines.

## The examples

One story: a town pays a dollar for every bottle found on the beach.

- `examples/scene-1.html`: a bottle, a mayor, a dollar.
- `examples/scene-2.html`: ten minutes for the next one, then an idea.
- `examples/scene-3.html`: a factory sells them for forty cents.
- `examples/scene-4.html`: dig, or have them delivered.
- `examples/scene-5.html`: a hundred of them, and who paid whom.
