# Two Worlds

A figure in a knitted hat has a perfect plan. It is made in a clean white room where everything makes way, and then it goes outside. Clean even ink, flat bright clothes, two places that could not be less alike: white tiles in true perspective, and painted rock under a real sky. One line of light runs through all of it and shows how the plan is doing: straight, over an edge, round, up, there.

Before any code, write the story in one sentence: what was the plan, what did the world do to it, what came of it. The line of light is the plan. In every shot it does one thing: runs, hangs, bends, snaps tight, arrives. A shot in which it does nothing can go.

**Only a few words from the user.** Take the plan from the subject (a launch, a diet, a school year, a house). White room: the plan. Wild: what happened. White room again: what the plan looks like now. Name no real person or brand.

A Scene loads five scripts, in this order: `kc-parts.js`, `motion.js`, `rig.js`, `people.js`, `places.js`. Copy an example and change its Parts: do not draw your own figure or rock.

## Units

`const { at, line, narrow, tall } = motion.page()`. All drawing is in `U`, the height of one grown figure (0.47 of the picture's short side, 0.6 in 9:16). x is counted from the middle of the stage, y UP from the ground. `at(x, y, w, h)` gives the box of a Part whose foot stands on x, y. At zoom 1 a 16:9 picture shows 1.9 U to each side of the middle, 9:16 shows 0.83. `tall` is true in 9:16.

## Colours

| Use | Colour |
|---|---|
| Ink: every outline, limbs | `#16181f` |
| White: heads, the room | `#ffffff` |
| Orange: the hero's shirt, nothing else | `#ff8a1f` |
| Teal: the hero's hat | `#12939b` |
| The line of light, the loud word | `#ff2f62` |
| Hair | `#3a2434` |

They are in `motion.C`. The white room has no colour of its own but greys from `#fdfeff` to `#b4bfcc`: whatever has a colour in it came from outside or belongs to the hero. Others in the cast wear green `#5fae4b`, blue `#4b6fe0` or yellow `#ffc62e`.

**The air** of the wild is one name in `SET.wild(g, t, cam, { air })`, and the rock takes the same: `'day'`, `'storm'`, `'dark'`, `'gold'`. `{ air: 'storm', to: 'gold', k }` turns one into the other, k 0 to 1 in 1.1 s. Turn it once in a film, at the hero moment. In `'dark'` give the people `{ dark: 0.42, rim: '#8f2b4d' }`, the line `dark: true`, and put `motion.glow(..., '#ff3a6b', 0.4, 1, 'screen')` on the rock beside it.

## Type

`Two Worlds` (Outfit Bold, in `fonts/`), loaded by `motion.js`.

- **The told line**: `motion.say(g, t, p['line-1'])` with a Part `{ lane: 'type', text, from, to, ...line(), color, ease: 'settle' }`. No plate: ink on the white, white on the wild. 3 to 7 words in 2 rows, 0.086 of the short side, broken by hand with `\n`. The words come up out of the line they stand on, 0.06 s apart. Words between stars are loud: they are pink and the line of light is drawn under them in 0.42 s. One loud bit to a line.
- It starts 0.2 to 0.4 after the cut, stands at least 1.4, and leaves 0.05 before the cut.
- `line()` is top left, and in 9:16 above the heads at 0.15 of the height. `line({ high: false })` puts it low, for a shot whose sky is full. Keep heads out of the left 0.55 of the picture's upper third in 16:9.

## The cast

A person is a Part with `wear`, `color` (of the shirt) and `acts`. `motion.people(g, t, p, { wind, dark, rim })` draws all of them.

- `wear.top`: `tee`, `hoodie`, `jacket`, `none`. `wear.hat`: `beanie`, `cap`, `helmet`, in `wear.cap`. `wear.hair`: `pony`, `bob`, `short`, `curly`, in `wear.hairs`. `wear.pack`: the colour of a backpack. `wear.boots`: 1 is muddy. `glasses: true`.
- The hero: `{ top: 'tee', hat: 'beanie', hair: 'pony' }`, `#ff8a1f`. After the wild the boots are muddy, and stay so.
- Height: the last number of `at`. A child 0.72, a tall one 1.06.
- `wind`: -2 to 2, blows the hair, over 0 to the right. Outside it is never 0.

## The acts

`[name, from, to, { more }]`, in seconds from the Part's own `from`. Start an act before 0 when it is already going on. Acts of the legs follow each other and may not overlap; everything else lies over them.

**Legs**: `walk` (0.45 to 0.6 s for each U, `to`, `start` when it comes in from outside), `run`, `jump` (`to`, `up`, `high`), `sit` (`seat`), `trip`, `climb` (`on`, `up`), `push` (`thing`, `to`), and two of this Style:

- `swing`, 2 to 2.4: `{ pivot: [x, y], long: 1.75, a0: -0.95, beat: 2.6, off: 0.82, fly: 0.45, land: [x, y] }`. Hangs on the line and lets go `off` seconds after it began. `a0` is the angle it starts at, under 0 from the left.
- `haul`, 1.6: `{ edge: x, up: y }`. Hangs on an edge, pulls, gets a knee up, stands. The void is at its back.

**Upper body**: `wave`, `point` (`at`), `think`, `shrug`, `celebrate`, `clap`, `talk`, `look` (`at`: an id, `[x, y]` or `'us'`), `nod`, `shake`, `facepalm`, `fold`, `gasp`, `idea`, `brace` (into the wind, an arm before the face), `hips`.

**Things**: a Part with `thing`: `reel`, `cup`, `box`, `phone`, `paper`, `stone`, or a function `(g, w, h, color, t) => ...` round 0, 0. `pick`, `put`, `throw`, `catch`, `give`, `take`, `carry`, all with `thing: 'id'`.

**Feelings**: `flat`, `happy`, `sad`, `scared`, `cross`, `tired`, `proud`, `surprised`. Let the last one run past the end.

## Layout

- **The camera** is Parts on the lane `camera`; the last one that is on counts. `see: [x, y]`, `zoom`, `push` 0.03 to 0.1 (always). `who: 'kid'` follows a head and `see` is counted from it, `stand: 0.78` keeps the height still, `lag: 0.18` lets the figure run ahead. `go: { see, zoom, from, to }` travels there. `hits: [[1.17, 0.018]]` is a knock.
- **9:16** is laid out for itself: every camera Part has `narrow: { see, zoom }`. Wide shots 0.6 to 0.95, near ones 1.1 to 1.5. The figure stands a little right of the middle, never cut at the side. In a wide shot, put what matters above each other: the way from the door to the top is 0.56 as wide there.
- Four sizes: far 0.3 (the whole mountain), wide 0.8 to 1.1, middle 1.3 to 1.6, near 1.9.

**The white room**: `SET.white(g, t, cam, { blocks })`. True perspective: `cam.at(x, y, z)` gives the place of a point z behind the cast (under 0: before it). `blocks`: `[x, y, z, width, height, depth]`, for those that act. They slide on the floor, they hang and breathe, they always make way. The door: `SET.door(g, cam, x, { open, through })`, 1.42 high, seen from the side you stand on; `through(g)` paints the other side. It is the cut between the worlds.

**The wild**: `SET.wild` for sky, peaks and valley, then three to five depths of rock, each a `motion.plate(g, 'a name', [x0, y0, x1, y1], (q) => SET.crag(q, edge, base, { rock, seed, sun, grain, grass, lit }))`. A plate is painted once and shown in every Frame, so it may be rich; a name stands for one painting in a Scene. `edge` is the top of the rock from left to right; `sun` -1 or 1 is the side the light comes from, the same in all of a shot. `SET.rock(g, x, y, w, h)` one stone, `SET.tuft` grass. Depths: 0.55 the far wall, 0.8 the near one, 1 where they stand, 1.35 dark and soft before the lens. `fine: 1.5` for a plate that is seen near.

**The line of light**: `motion.light(g, points, { w: 0.026, dark })`, through `motion.curve(points)` where it hangs or bends. `k` 0 to 1 draws it. In the hand it ends at the reel, later at the hip.

## Motion

- The figure moves with weight by itself: a dip before every large move, a little too far and back, hair last.
- Things of the white room move on springs that swing a little (`spring(s, 60, 11)`), without a sound of effort. Things of the wild fall, hit and stay.
- The gust: hair and dust turn within 0.2 s, and 0.05 later the figure braces.
- Real smear on fast moves: `motion.film(draw, { blur: [[4.8, 5.4]] })`, only the seconds in which the picture flies.
- 0.4 of stillness before the jump. 0.5 after the landing.
- The large move: from the figure to all of it in 1.9 s, `zoom` 1.5 to 0.3, once in a film.

## Pace

20 to 26 s, 4 to 6 Scenes, 1 or 2 shots to a Scene, one spoken line to a shot, 2 to 3 s each.

1. The white room: the plan works. Everything makes way.
2. The door, the wide view, the edge.
3. The dark: the fastest Scene, then the slowest.
4. About two thirds in: over the edge, the light turns, the camera goes back until all of the way is seen.
5. The white room again, with something in it that came from outside.

**When the user brings a recording of their voice** it leads: one shot for each sentence of `says` in `.kapecut/film/clips.json`, every cut between two sentences, the act that shows the sentence starts 0.2 before its most important word. Leave the told lines out: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#16181f", "accent": "#ff2f62" }`.

## Avoid

- Colour in the white room that nobody brought in.
- An empty wild: no fewer than three depths of rock.
- The line of light as decoration. It is one line, it has a beginning and an end, and somebody holds it.
- A second typeface, a plate under the words, thin grey words.
- More than one turn of the light, more than one flight of the camera.
- A figure that only stands: it holds, looks, leans into the wind.
- Somebody hurt. The jump is on purpose and they land.

## The examples

One story: a straight line goes outside.

- `examples/scene-1.html`: the white room. Blocks that make way, the line laid on the floor, the door.
- `examples/scene-2.html`: the canyon by day. The gust, the look down, the jump.
- `examples/scene-3.html`: the dark. A swing on the line, a landing, a climb with the camera behind it.
- `examples/scene-4.html`: the top. Over the edge, storm to gold, the camera goes back to all of it.
- `examples/scene-5.html`: the white room with a rock. A block bumps into it and learns to go round.
