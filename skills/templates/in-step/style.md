# In step

Beads hang on strings from one white line, and every string swings to its own beat. It looks like a mess. It is a name: each string carries the squares that one column of the letters needs, so it can be read only while they all hang the same way. A small actor tries to stop them one by one and fails. Then it gets up on the line and moves that.

Before any code, write in one sentence what the strings are in this film (tools, people, days), what stopping one by one looks like, and what the line is. The name is in the picture from the third second on; nobody may see it before the strings agree.

**Only a few words from the user.** Then the strings are the people or things that have to come together in their world (voices, tools, orders, days), and the line is the one thing that moves them all: the beat, the list, the evening. The name in the beads is theirs, or their one word, 3 to 7 letters (`CHOIR`); of a longer one take the part that is said. What is said stays as short as in the examples and names their things: `One voice? Easy.` The count counts them: `voices`, `in tune`. No number, day or place that they did not give.

Sizes below are parts of the picture's short side `S`. In the world `y` is 0 at the line and grows downwards, the floor is at 0.84. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The wall | `#19351d`, `#28592f` where the lamp points, `#0c1a0e` where it does not |
| Its squares | `#4c7a53` at 34% |
| Out of step | `#7b9484` |
| In step, and the field behind a marked word | `#97f9a2` |
| The line, the slip | `#fafcfa` |
| Words on the slip | `#0e1f11` |

The bright green has to be earned: a string gets it when it is in step or held still. It turns white for 0.35 at that moment.

## Type

`Step Grotesk` (Bricolage Grotesque, in `fonts/`), loaded by `motion.js`.

- What is said: weight 800, 0.074, in a white slip that grows word by word. One word of each line gets the green field (`mark` on the Part, else the longest). `motion.slip`.
- The count: 0.046, under the slip. `motion.tally`.
- The name: the condensed cut at 800, cut into squares of 0.0225, 0.9 wide and 0.5 high. `motion.strings` does it for any word; 3 to 7 letters read best.

Lines of 2 to 6 words, the shorter the better.

## Layout

- The line at a quarter from the top, the beads below it, the slip at 1.39 from the top, the count under that. They stay there in every Scene.
- The actor is 0.17 wide: small on the floor, then on top of it all.
- One square of the wall is two beads wide (`CELL`, 0.045). When the strings hang still the name sits in the squares.
- Every bead throws its shadow 0.03 to the right and 0.042 down on the wall. That is the depth: keep it.

## For an app (9:16 with `platforms`)

The slip, the count, the name and the actor's face go into the free area. The world does not: never make it smaller to fit in. Give the Part `name` `full: true`, in every Scene, with `w: S * 0.7, h: S * 0.4`. Then more strings hang on both sides of the name, out over both edges, bright only in the name, and the floor shines and shows all of it upside down, down to the lower edge.

The numbers for TikTok, in px at 1080 x 1920. For other apps move them by what their free area differs:

| What | Where |
|---|---|
| The slip | `x: 120, y: 244, w: 660, h: 112`, above the line |
| The count | under it, `x: 250, y: 372, w: 400, h: 60` |
| The camera's `x` | the example's plus `90 / (zoom * S)`: the world stands in the middle of the free area, at 450 |
| Scenes 1 to 3, the actor on the floor | the example's `y` and `zoom`: the floor is at about 1370 |
| Scene 3, once it is on the line | `y` 0.22, `zoom` 0.96, where Scene 4 begins |
| Scene 4, the beat | `y` 0.22, the example's `zoom` times 0.86: the line is at about 730, so the actor hops under the count |
| Scene 5, as one | `y` 0.29, `zoom` times 0.86 |
| Scene 6 | `y` 0.278 and `zoom` 0.86 while the name stands, then to the example's last picture |

The Part `name` gets the `x` and `y` at which the name is seen when it stands still: 124, 888, 650 wide, 372 high.

## Motion

- **Adrift**: each string swings 17 to 32 degrees at its own speed (4.1 to 6.6 radians a second). `motion.adrift`. The lower beads come 0.055 later for each 1 of length, so a string bends a little.
- **Held**: a string stops in 0.12 when the actor's head is under it, and is off again 0.5 after it left. The stays get shorter: 1.15, 0.5, 0.4, 0.35.
- **The throw**: the actor hangs on one string through 26, 26, 44 and 72 degrees, lets go, turns once in 0.72 and lands on the line, which gives way by 0.06.
- **The beat**: ten hops, 0.475 apart. Each dents the line (`hits`, `motion.sag`) and the dent runs out to both sides at 1.5 a second. A string joins as the actor passes: 0.55 from its own swing to the common one. Each swings a little after the one to its left, so what is in step moves as a wave.
- **As one**: the wave gets slower and wider, up to 41 degrees, while the strings close up until the whole name swings as a sheet. The camera goes along and leans by a ninth of the angle. Then it dies away in 2 s.
- **The light** goes through the name once, from left to right, in 0.7.
- **One hop**: 10 degrees that run from the middle to both ends and back to rest in 1.2.
- **Camera**: `motion.view` with `x`, `y`, `zoom`, `r`. Close (1.75) for the one string, about 1 for the rest.
- **Blur**: `motion.film` around every Scene draws a fast Frame up to 32 times and averages.

## Pace

29 s, six Scenes. A calm first 2 s, then noise and a chase that gets quicker, a throw, a steady beat for 5 s, the widest swing at 21 s, and then 1.5 s in which nothing moves and the name is there. The last Frame is the first one: one string, one actor under it.

The strings swing on through every cut: a Scene adds its `START` to its own time. When you change a Scene's length, change the `START` of those after it.

## Avoid

- The name in plain letters anywhere before the end.
- A string that joins without the actor passing over it.
- More than one marked word in a line.
- Bright green on anything that is not in step.
- A slip wider than 0.9 of the picture: shorten the line.
- Beads that fall, break or fly off. They only swing.

## The actor

`wispy.js` draws Wispy, a small ghost of BrewedOps. Its art is not under the MIT License of the rest: keep it for films about Wispy. Every other film puts its own actor in. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ actor })
```

`actor(g, { pose, since, now, look, blink, hands })` draws it in a box 200 wide and 186 high: its soles in the middle of the lower edge (100, 186), its body from 38 to 162, its eyes at 70, 64 and 130, 64. A person, an animal, or the thing itself with two eyes and two short legs. It is small, 0.17 wide, on dark green: skin, white, yellow or red, not green. Large head, one strong colour of its own, dark outlines 6 wide, no fine lines. `hands` says where its two hands are now, `{ L: [x, y], R: [x, y] }` in the same box: lead both arms from the shoulders (60, 122 and 140, 122) there, so that it really touches what it touches. `look` moves the pupils and the face. The film hops, leans, squashes and lights it: draw it upright, in one place, in plain colours, with no shadow and no light of your own. The poses it is given: `proud`, `talk`, `fright`, `stern`, `ready`, `strain`, `squeeze`, `droopy`, `cheer`: at least other eyes, brows and another mouth for each. Hair, skin, clothes and colours are the same in every Scene. It stops a string with the top of its head, so nothing thin stands up there, and lands on the line with its soles. `motion.hops` gives its feet (`x`, `y`, `r`, `sx`, `sy`).

## The examples

- `examples/scene-1.html`: one string, then all of them.
- `examples/scene-2.html`: the actor stops one after the other; they slip.
- `examples/scene-3.html`: it holds on, is thrown, and lands on the line.
- `examples/scene-4.html`: the beat; the strings join from left to right.
- `examples/scene-5.html`: they swing as one and come to rest as the name.
- `examples/scene-6.html`: the name, one hop, and back to the one string.
