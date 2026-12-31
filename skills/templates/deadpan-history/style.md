# Deadpan History

People with large round heads and full period dress, in painted places full of wood grain and brass. Somebody has an ordinary problem and gives it an official solution. We see the flaw before they do. The voice stays calm, the picture does the joke, and then a face is held for one second too long.

Before any code, write it in one sentence: the problem, the solution, who pays. Keep what is known apart from what is made up: a true story gets true clothes and dates, a made up one says no year.

**Only a few words from the user.** Look for the decision in the subject and the person who is proud of it. Name no real person, make nobody look like one, use no brand.

A Scene loads four scripts, in this order: `kc-parts.js`, `people.js`, `motion.js`, `places.js`. Copy an example and change it.

## Units

1280x720 when the picture lies. In 9:16 the same world is seen from x 280 to 1000 and y -256 to 1024, so what matters is moved together, not cut off. `const { a, tall, film } = motion.page()`, then `const set = places(a)`. `a` is the painter: `path`, `box`, `oval`, `line`, `at(x, y, scale, radians, draw)`, `grad`, `clip`, `rand(seed)`, `cache(key, x, y, w, h, draw)` for art that does not move.

## Colours

| Use | Colour |
|---|---|
| Outline, warm black | `#231d21` |
| Heads | `#fff4ed`, also `#cf9468`, `#a9683c`, `#f7d5b3` |
| Navy: the one in charge | `#26365c` |
| Red: hats, seals, flags | `#a82a2c` |
| Brass: trim, lilies, frames | `#e0b354` |
| Wood | `#8a4a2b` in the light, `#4f2418` in the dark |
| Water | `#7fb4b8` far, `#275e79` near |
| Captions | `#fff9ec` |

Everything large has a soft gradient of its own colour and fine grain (`a.tuft`). Red belongs to what the story is about: here the label and the flag.

## Type

`Deadpan` (Archivo Black, in `fonts/`), loaded by `motion.js`, for captions and for signs in the picture.

- A caption is a Part `{ lane: 'type', text, from, to, ...told(), color: '#fff9ec' }`: 34 units high, one line, in the middle at 646 of 720, 42 units in 9:16 at 1082 of 1280. An edge of a fifth of its size in the outline colour.
- 2 to 6 words, one plain sentence with a full stop. The funny word is never marked.
- It stands while it is spoken, 1 to 2 s, and is gone in the pause after it.

## The cast

`motion.person(part, who, pose, facing)` draws somebody in their Part's box: `motion.stand(x, feet, size, [x, feet, size])` gives the box, the list is for 9:16. Size 1 is 330 high; 0.6 to 0.9 in a group, 1.5 at a table.

- By name: `captain`, `sailor`, `carpenter`, `official`, `vintner`, `clerk`.
- By number, 0 to 15: 0 mason, 1 tax officer in a wig, 2 clerk with glasses, 5 and 7 and 15 ladies, 8 cook, 9 farmer in a straw hat, 10 cook in a tall hat, 11 mayor, 12 guard, 13 woodsman, 14 butler.
- A new one goes into `CAST` in `places.js`: `{ like, row, coat, locks }`, where `like` is the number it starts from.

`pose`: `tilt` and `lean` (radians, units), `look` -1 to 1, `blink`, `mouth` (-1 sad, 0 none, 1 open, 2 small o), `smirk`, `angry: 1` with `lipShape: 3` for bared teeth, `wide: 1` with `gx`, `gy` for eyes that see it. `hand` and `back` are the wrists, counted from the feet, x forward and y up as a minus, no further than 177 from the shoulder. `prop` is a drawing held there, with `angle`, `propScale`, `socket`, and `grip: 'back'` for the arm in front.

## Layout

- The place takes the whole picture. People stand left, the thing they are proud of stands right, both in the picture from the start.
- Three or four sizes: everybody, two at a table, one face so near that the hat is cut, one thing filling the picture.
- Those who watch stand in steps: small in front, tall behind, each with a face of their own.
- 9:16: the hero left and large, the others low at the right, the thing above them. The lowest 0.15 stays free.
- Heads, hands and what they hold stay out of the band from 610 to 680.

## Motion

- Bodies are still. A head tilts 0.05 to 0.15, an arm moves in 0.2 to 0.3 s and then holds. Everything goes soft at both ends: `motion.ease`, `motion.keys(t, [[t, value], ...])`.
- Eyes come first, then the head, then the mouth. `motion.held` changes a face at once, with no way between.
- One flying camera to the point of the hit and back: 0.15 s, zoom 1 to 3, with `film(draw, { smear: [[from, to]] })` for those seconds.
- What breaks takes its time: a crack of 0.75 s, half a second of nothing, then all of it.
- Water, flags and sails move all the time, slowly.

## Pace

15 to 20 s, 5 Scenes, a cut every 1.3 to 4 s. The longest shots are the ones in which nobody does anything.

1. The proud thing, whole. One detail of what will go wrong.
2. The careful try. It fails. A look at us. A harder try.
3. It works, too well. Hold everybody's eyes on it.
4. Somebody else, far off, is delighted.
5. Back to those who paid. Silence, and one last small insult.

**When the user brings a recording of their voice** it leads: one caption for each sentence of `says` in `.kapecut/film/clips.json`, every cut in the pause between two sentences, the hit in the pause after its sentence, and a second of silence before the last face. Leave the captions out then: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fff9ec", "ground": "#231d21", "accent": "#e0b354" }`.

## Avoid

- Anybody laughing at the joke. Laughter belongs to those who do not know.
- Exclamation marks, marked words, more than one line of words in 16:9.
- A photo or a painted portrait for a face: every head is a plain disc.
- A thin background: no place without wood, brass, cloth or water.
- Bouncing people, shaking cameras, more than two camera flights.

## The examples

One story: a new ship and a bottle of champagne.

- `examples/scene-1.html`: the ship, then the bottle, close.
- `examples/scene-2.html`: a careful tap, a look, a big swing.
- `examples/scene-3.html`: the hit, the crack, the ship goes down.
- `examples/scene-4.html`: the winery, a seal of quality, cheers.
- `examples/scene-5.html`: the flag goes under and a gull sits down.
