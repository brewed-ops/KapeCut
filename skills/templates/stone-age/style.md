# Stone Age

Cave people with large heads, thin black limbs and heavy eyelids. One of them has a good idea. The others have notes. Scratchy pen, hatching, a warm cave, all of it on a hide with torn edges. Nobody smiles for long and nobody notices what they have found.

Before any code, write the story in one sentence: who has the idea, what is wrong with it for the others, what comes of it by accident. The joke is always the same one: the words are smaller than what just happened. A shot in which nobody makes, says or loses anything can go.

**Only a few words from the user.** Take the idea from the subject (an app, a new shop, a meeting that should have been a letter) and find the thing of stone, wood, fire or soup that stands for it. Name no real person or brand. Nothing modern is ever in the picture; only the talk is modern.

A Scene loads five scripts, in this order: `kc-parts.js`, `motion.js`, `rig.js`, `people.js`, `places.js`. Copy an example and change its Parts: do not draw your own figure, cave or hill.

## Units

`const { at, line, narrow, tall } = motion.page()`. All drawing is in `U`, the height of one grown figure (0.47 of the picture's short side, 0.6 in 9:16). x is counted from the middle of the stage, y UP from the ground. `at(x, y, w, h)` gives the box of a Part whose foot stands on x, y. At zoom 1 a 16:9 picture shows 1.9 U to each side of the middle, 9:16 shows 0.83.

## Colours

| Use | Colour |
|---|---|
| Ink: outlines, limbs, hatching | `#1c1411` |
| Paper: heads | `#f7f1e6` |
| The hide round the picture | `#efe3c8` |
| Ochre: rock in the light, pelts | `#c9873c` |
| Rust: pelts, paintings on the wall | `#a9482a` |
| Fire, the loud word | `#ff7a1c` |
| Stone: what they make | `#a7a197` |

They are in `motion.C`. All of it is brown but two things: the fire, and what they have made, which is the only grey in the cave. Pelts are `#d9963f` for the one with ideas, `#8d8478` for the chief, `#6f4a33` for the elder, `#a9482a` for the small one. Blue is only in the way out of the cave, at night `mouthAt: 1.45`, by day `day: true`.

## Type

`Stone Age` (Londrina Solid Black, in `fonts/`), loaded by `motion.js`.

- **The told line**: `motion.say(g, t, p['line-1'])` with a Part `{ lane: 'type', text, from, to, ...line(), color: '#fbf3df', ease: 'pop' }`. Cream letters with a thick ink edge, one row, 0.09 of the short side low in the middle, in 9:16 two rows of 0.115 at the top. Words between stars are loud: fire orange.
- 3 to 5 words, as flat as can be: "It is very round." No exclamation mark, ever.
- It stands at least 1.2, starts 0.2 to 0.5 after the cut, and ends with the shot.
- The faces stay out of the lowest 0.2 of a 16:9 picture and the upper 0.3 of a 9:16 one.

## The cast

A person is a Part with `wear`, `color` (of the pelt) and `acts`. `motion.people(g, t, p)` draws all of them.

- `wear.pelt`: `spots`, `stripes`, `shaggy`, `plain`. `wear.hair`: `wild`, `mop`, `long`, `knot`, `bald`, in `wear.hairs`, with `wear.brow` for the brows. `lashes`, `twig` (in the hair), `beard`, `tusks` (a necklace), `wide: true` with a `skin` colour for a heavy one, `young: true` for a smooth face.
- Tell them apart by outline: one wild head of hair, one wide one, one small one, one in long grey hair. Four are enough.
- Height: the last number of `at`. The small one 0.66, the chief 1.04.
- **The lids** make the Style: every feeling keeps them half down. `flat` is the face for everything. `surprised` opens them, once or twice in a film.

## The acts

`[name, from, to, { more }]`, in seconds from the Part's own `from`. Start an act before 0 when it is already going on. Acts of the legs follow each other and may not overlap; everything else lies over them.

**Legs**: `walk` (0.55 to 0.8 s for each U, `to`, `start` when it comes in from outside), `run`, `jump`, `sit` (`seat`), `trip`, `climb`, `push` (`thing`, `start`, `to`).

**Work, new in this Style**: `strike`, `{ at: [x, y], beat: 0.55 }`: chisel in one hand, the hammer comes down on every whole beat. Draw the two tools at `motion.joints(t, p, id).arms`, as in scene 1, and `motion.chips(g, x, y, t - hit)` at each blow.

**Upper body**: `point` (`at`), `look` (`at`: an id, `[x, y]` or `'us'`), `talk`, `nod`, `shake`, `shrug`, `think`, `fold`, `facepalm`, `show`, `gasp`, `idea`, `wave`, `celebrate`, `clap`.

**Things**: a Part with `thing`: `wheel` (with `cut: { sides, broken }`, four numbers 0 to 1 that take its sides off), `bowl`, `club`, `meat`, `stone`, `stick`, or a function `(g, w, h, color, t) => ...` round 0, 0. `pick`, `put`, `throw`, `catch`, `give`, `take`, `carry`, all with `thing: 'id'`.

**Feelings**: `flat`, `tired`, `cross`, `proud`, `happy`, `sad`, `scared`, `surprised`. Let the last one run past the end.

## Layout

- **The camera** is Parts on the lane `camera`; the last one that is on counts. `see: [x, y]`, `zoom`, `push` 0.05 (always). `who: 'chief'` looks at a head and `see` is counted from it. `hits: [[0.5, 0.006]]` is a knock.
- Three sizes: the group 1.1 to 1.3, the work 1.6 to 1.95, one face 2.45. The valley at 0.4, once.
- **9:16** is laid out for itself: every camera Part has `narrow: { see, zoom }`. Group 0.86 to 1, work 1.16 to 1.4, face 1.85. Let one of the group go rather than make all of them small.
- **The cave**: `SET.cave(g, t, cam, { mouthAt, day, fireAt, paintAt }, inside)`. Three things to see behind the cast: the fire, the paintings, the way out. Keep heads off the paintings.
- **Outside**: `SET.valley(g, t, cam, { sun, late })`, then the ground as `motion.plate(g, 'a name', [x0, y0, x1, y1], (q) => SET.land(q, edge, base, { color, seed }))`. A plate is painted once, so it may be rich. `SET.rock`, `SET.bush`, `SET.mammoth(g, x, y, size, t, seed)`.
- `motion.hide(g)` last, before the words: the torn edge of the hide, 0.026 of the short side.

## Motion

- They hardly move, and then one part does: a brow, a finger, the eyes. Hold a group still for 0.8 to 1.2 s after a line.
- The pen line trembles by itself, on twos. Add no shake of your own.
- Work goes in blows: 0.55 s a beat with care, 0.32 in a hurry.
- What is heavy tips slowly and falls fast: 0.95 s to tip, then a blow every 0.3 to 0.4, each with `chips` and `puff`.
- Real smear only in the fall: `motion.film(draw, { blur: [[4.1, 6.05]] })`.

## Pace

15 to 28 s, 4 to 6 Scenes, 2 shots to a Scene, each 2 to 2.6 s. A row of quick cuts may stand once, 0.8 down to 0.35 s each.

1. Somebody makes something, and it is good.
2. The group looks at it. One of them has a note.
3. The notes are carried out, in quick cuts. It is worse. They nod.
4. About half way: outside, uphill, and it goes wrong into something better, which nobody sees.
5. Back in the cave with the next idea, and the same face.

**When the user brings a recording of their voice** it leads: one shot for each sentence of `says` in `.kapecut/film/clips.json`, every cut between two sentences, the face that answers comes 0.2 after the last word. Leave the told lines out: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fbf3df", "ground": "#1c1411", "accent": "#ff7a1c" }`.

## Avoid

- Wide open eyes and big smiles. More than two `surprised` in a film.
- A second typeface, more than one row of words in 16:9, a plate under them.
- Anything modern in the picture. A clean, even line.
- Clubs on heads, hunger, death. What gets hurt is the stone.
- More than four people in a shot, or two with the same outline.
- An empty wall: fire, paintings or the way out are always in the picture.

## The examples

One story: how the wheel was improved.

- `examples/scene-1.html`: she makes the wheel. Work close by, then the cave.
- `examples/scene-2.html`: the group and the first note.
- `examples/scene-3.html`: versions two to nine, a day to each cut.
- `examples/scene-4.html`: up the hill and down it. The corners come off.
- `examples/scene-5.html`: soup, and the next note.
