# Leap year

A counter on a desk in a dark room is about to turn. It throws out the pictures of everything since the last time, and then it jams half way. Someone small has to run through all of it once more before the number falls into place. One take, no cut: room, picture and number are in the same space, and the lens flies between them.

Write the story in one sentence before any code: what is counted, from which number to which, what the pictures between them are, and what is seen in the last one.

**Only a few words from the user.** Then ask what turns: closed to open, the last hour to the first, one day to the next. The four signs are a time (`6:59` to `7:00`), a day (` THU` to ` FRI`, with a space in front), a count, or a year. The last one is the orange one: it has to be a sign that changes. A time or a date only when the user gave it; without one, take the day they named, or `0000` to `0001` for a first. The twelve words are then twelve short ones from their world, of 3 to 5 letters, in the order in which it happens, never the months. The twelve places stay as they are: they are the road there.

Sizes are parts of the picture's height, or units of the room: the counter is 0.92 wide and 0.335 high, a picture 0.51 by 0.3. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The room at night | `#160d0b` to `#2a1712`, the desk `#4a2917`, lamp light `#ff9a3c` and `#ffc67a` |
| The room in the morning | `#4d3029` to `#6f4836`, sun on the boards `#ffc480` |
| The counter | enamel `#2f5d50` to `#143029`, brass `#fbe2a4` to `#54340f`, drums `#1b1917`, digits `#f4ead6` |
| The drum that turns | `#e2562a`: the only orange thing, so the eye knows where to look |
| Frames of the pictures | `#efe9dc` |
| The last picture | night `#0d1c40`, then `#2f6296`, `#e58f74`, `#ffd58c` |

The pictures bring all other colours, and no two neighbours have the same ground: snow, dusk, blossom, wet town, green, sea, sand, red evening, meadow, fire red leaves, rain, fireworks.

## Type

Year Sans (Schibsted Grotesk), 800 on the drums, 850 behind the mountains, 650 for the line.

- A word in a picture stands **behind** its mountains and trees and in front of its sky: 0.36 of the picture's height, its foot at 0.42, at 0.55 when round trees stand before it. 3 or 4 capital letters.
- The new number does the same at 0.4, and is the only word that moves by itself.
- The line: 0.068, one, at most 4 words, in the ground of the last picture. It is the only place that says what the film is about, so it holds for 3 seconds at least, also when the user gave a name for it; one of the twelve words says it too.
- No captions. If the story needs one, the pictures are wrong.

## Layout

- The counter is in the middle, 24% to 40% of the width. The space round it stays free: no picture comes closer than 0.03 to it.
- 20 pictures at 1.1 to 3 from the lens, so the near ones are three times the far ones. Some are cut off by the edge.
- The ring: 12 pictures, radius 1.06, a gap of 0.04, round the counter. From above (lens at 1.2, looking down 23 degrees) all of it is in the picture.
- In the run the picture in front fills the height and its neighbours show at the sides.
- The ghost is 0.2 on the counter, 0.09 in the run, 0.066 at the end: small in front of what it has done.

## Motion

- **The burst**: a picture each 0.185, out of the slot, 0.9 to its place (`1 - (1 - x) ** 4`), turning five radians on the way. With each one the drum creeps on by a fortieth.
- **The jam**: the drum shakes at 34 rad/s, and the time of all pictures runs out within 0.35. Then almost nothing moves for a second.
- **The stomp**: 0.5 in the air, lands with 30% less height; pictures jolt by 0.02. It does not help. That is the point.
- **The ring**: 0.95 for each picture, 0.035 apart, on an arc.
- **The run**: the ring turns in pushes. A picture lingers in front while its word is read, then the next swings in. The ghost jumps the gap each time, 0.05 high, with a small hop between. The first picture takes 1.4, the seventh 0.5. Grains of the ground fly from its feet.
- **The clunk**: spring 520, 21. The counter, the pictures and the lens shake at 24 to 38 rad/s, dying at 6 to 7. On this beat the night ends.
- **The number rises** in 1.5 from behind the mountains, slow at both ends, and the sun comes up inside its zero.
- **Pictures are windows**: what is far in them shifts less than what is near as they turn by.
- **Blur**: 4 pictures for a Frame at rest, 8 to 12 in the storm, 20 in the run, over 0.02 of time.

## Pace

24 s in three Scenes that join without a seam. 0.7 of sleep, 4 of plenty, 1.2 of nothing, 1.4 of falling into line, 7 of run that gets faster, the clunk at 15.1 (63%), then 1.4 of silence in front of a mountain. The number takes its time. The way home is quick, and the last second is the first one again, in daylight.

## Avoid

- A cut. If two places must meet, turn the ring or fly there.
- Pictures that change like a slide show, or flicker: each one is passed, never swapped.
- A second orange thing, a second line, a glow without a lamp or a sun.
- A word that is in front of its mountains.
- A ghost that is larger than a third of the picture, or that watches while the film goes on without it.

## Making it yours

`motion.js` holds the film. The words, the two numbers and the drum's colour are Parts in the examples. The numbers may be anything of four signs that differ in one or more of them: years, versions, a count. The twelve places are lists of numbers in `LANDS` and `YEAR` (sky, sun, mountains, trees, water, town, what falls); when they change, no picture file is needed. The moments of the film are in `AT` and `LAP`. It paints with WebGL 2.

The small ghost is Wispy of BrewedOps, drawn by `wispy.js`. Its art is not under the MIT License of the rest: keep it for films about Wispy. Every other film puts its own actor in. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ actor })
```

`actor(g, { pose, since, look, blink, runs, step })` draws it in a box 200 wide and 186 high: its soles in the middle of the lower edge (100, 186), its body from 38 to 162, its eyes at 70, 64 and 130, 64. A person, an animal, or the thing itself with two eyes and two short legs. It is small in every picture, so: a large head, one strong colour that is in none of the pictures (white, yellow, red), dark outlines 6 wide, no fine lines. `runs` is true while it runs to the right: swing the legs and arms by `Math.sin(step * Math.PI)` and turn the head to the right. The film moves, leans and squashes it, so draw it upright and in one place. The poses it is given: `sleep`, `fright`, `idle`, `cheer`, `ready`, `stern`, `squeeze`, `droopy`, `proud`: at least other eyes and another mouth for each.

## The examples

- `examples/scene-1.html`: the counter throws out its year and jams; the ghost stomps on it, then leaps into January.
- `examples/scene-2.html`: twelve pictures, one lap; the lens goes up, and the number falls into place.
- `examples/scene-3.html`: the last picture is a morning; the new number rises; the year goes back into the counter and the ghost to sleep.
