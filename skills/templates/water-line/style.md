# Water line

One world, cut open from the side: night sky, soil, a deep dry pit. At its bottom sits a boat, and in it an actor who is sure it will sail. Every night it carries one cup of water. For most of the film nothing seems to come of it; then the ground lets go of the boat, and the same water throws it over the rim.

Before any code, write in one sentence what the cup is in this film (a page a day, a coin, ten minutes of practice), what the boat is waiting for, and what makes the water sink for a while. All Scenes show the same pit from another height. Never leave it for another place.

**Only a few words from the user.** Then find the small thing they do again and again (a jar filled, a stitch, a page, a coin) and say it in the teller's plain voice, as a tale: `A baker had a boat.` The water is always water; what it is poured from is theirs. The count under the pit counts plain nights, and the marks on the wall with it: no money, no customers, no years, nothing that could be read as a fact about them. The name is the one they gave, 3 to 8 letters, or the thing in one word.

Sizes below are parts of the picture's short side `S`. In the world `y` is 0 at the rim and grows downwards: the shelf with the boat is at 2.02, the floor at 2.52. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Soil, cut | `#130e0a`, warmer near the rim |
| The wall at the back of the pit | `#251b14` |
| Night sky | `#0b141c` above, `#1b2d3b` at the ground |
| Water | `#1f6fbd` at the top, `#123d70` deep down, `#4590cf` for its surface |
| Outlines | `#e9dfc9`, 0.002 to 0.004 thin |
| Words | `#f6f1e4` |
| The lamp on the boat, the only warm light | `#ffc46b` |

Blue belongs to the water. At first it is a strip at the bottom; at the end it is half the picture. Nothing else is blue but the night.

## Type

`Fable Serif` (Young Serif, in `fonts/`), one weight, loaded by `motion.js`.

- The teller's words: 0.104, one word at a time, always in the same place in a Scene. `motion.caption`; its last argument is when each word comes.
- The count, cut into the soil: 0.27, an outline that fills with water as the pit does.
- Marks on the wall: `motion.back`, `marks: [[y, text]]`. They say how many cups that height takes.
- The name: 0.31, standing in the water. The line under it: 0.088.

Short words. Nine at most in a Scene.

## Layout

- The pit runs down the middle, 0.95 wide at the rim, with a narrow well on the left and the shelf on the right.
- Close: the actor is a third of the picture wide and the shelf stays out of sight. Wide: the whole pit, the actor 0.15 wide. There is little between those two.
- The teller's words stand in the upper third, in the pit or in the sky, never over the actor.
- The moon stands alone: no tree within 0.36 of the middle.

## Motion

- **The cup** tips by 108 degrees; the water falls as `p ** 1.85`, as a chain of six drops that shrink to 0.6. `motion.cup`, `motion.drop`. The camera falls with it.
- **Water** is a real surface: `motion.wave` adds a swell (0.002 in the pit, 0.016 when it rises) and rings `[when, x, height]` that run out from each hit. Give the same `how` to everything that floats. `motion.waterBack` goes behind the boat, `motion.water` before it.
- **The boat** rides the wave and leans up to 5 degrees; the lamp swings against it at 1.6 times. `motion.aboard` sets the actor in it.
- **Nights** go by faster and faster: the first takes 0.8, the thirtieth 0.05. The count, the sun and moon and the pouring share one clock.
- **The floor lets go**: a drop, 0.26 of nothing, a creak, then the boat lifts by 0.03. Small.
- **Over the rim**: the level climbs as `t ** 1.9`; the boat is thrown 0.62 high for 0.66, tilts 15 degrees up and then down, and lands with 17 drops and a ring of 0.07.
- **The name** comes up from below, letter by letter, 0.11 apart, on a spring (95, 8). The letter under the boat lifts it out of the water; it rocks and stays.
- **Camera**: `motion.view` with `x`, `y`, `zoom`. Slow, but for the drop, the reveal and the rim. A knock of 0.008 to 0.016 for a hit.
- **Blur**: `motion.film` around every Scene draws a fast Frame up to 32 times and averages.

## Pace

29 s, six Scenes. Slow start, a joke at 3 s when the pit is seen, a run of nights that speeds up, then a stop: the water sinks, and 1.5 s in which the actor sleeps and nothing moves. The leap comes at 22 s. The last Frame has the boat exactly where the first one has it, with a sky behind it instead of a wall.

Every cut keeps one thing in place: the pit, the water line, or the boat on it.

## Avoid

- Water that rises without a cup, before the ground lets go.
- An actor who is told it was right. Show the boat float.
- More than one lamp; a glow on anything else.
- Rows of words, labels with lines, a chart of the count.
- A word of the teller across the actor, the moon or a mark on the wall.
- The pit empty of the boat: it is seen in every wide picture.

## The actor

`wispy.js` draws Wispy, a small ghost of BrewedOps. Its art is not under the MIT License of the rest: keep it for films about Wispy. Every other film puts its own actor in. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ actor, cup })
```

`actor(g, { pose, since, now, look, blink, hands })` draws it in a box 200 wide and 186 high: its soles in the middle of the lower edge (100, 186), its body from 38 to 162, its eyes at 70, 64 and 130, 64. A person, an animal, or the thing itself with two eyes and two short legs. It stands on the rim at night, and in the boat you see it from the waist up, lit by the lamp: light skin, a pale or red or yellow top, not blue and not brown. Large head, one strong colour of its own, dark outlines 6 wide, no fine lines. `hands` says where its two hands are now, `{ L: [x, y], R: [x, y] }` in the same box: lead both arms from the shoulders (60, 122 and 140, 122) there, so that it really touches what it touches. `look` moves the pupils and the face. The film hops, leans, squashes and lights it: draw it upright, in one place, in plain colours, with no shadow and no light of your own. The poses it is given: `proud`, `idle`, `droopy`, `ready`, `squeeze`, `talk`, `fright`, `sleep`, `cheer`: at least other eyes, brows and another mouth for each. Hair, skin, clothes and colours are the same in every Scene.

`cup(g, full)` draws what it pours from, in its right hand: the hand holds it at 0, 0, it is 40 wide and goes up to -34: a jar, a ladle, a can, a mug with a sign. The film tips it.

## The examples

- `examples/scene-1.html`: the boat, close, and then the pit it sits in.
- `examples/scene-2.html`: one cup, poured from the rim and followed down.
- `examples/scene-3.html`: the nights, the count, the weeks when it sinks.
- `examples/scene-4.html`: asleep; the floor lets go.
- `examples/scene-5.html`: up, over the rim, before the moon.
- `examples/scene-6.html`: the name comes up under the boat.
