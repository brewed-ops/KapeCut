# Stickman

A stick figure with a small problem, told day by day in bold two-colour print. A black brush line that is never quite still, flat colour printed a little beside its line, dots for shade. The figures have joints and weight: they bow for what they lift, fall flat, get up again. The places are whole and coloured, and the light says what time it is and how it goes.

Before any code, write the story in one sentence: who wants what, what goes wrong, what is different at the end. Then one thought per shot. If a shot could be left out and the story is still clear, leave it out.

**Only a few words from the user.** Make them a story of 7 days or fewer: day 1 the problem, a day on which it gets worse, the day somebody acts, the day after. Take the hero from the subject (a baker, a boss, a cat owner), one other person, and one thing they all want. Name no real person or brand.

A Scene loads four scripts, in this order: `kc-parts.js`, `motion.js`, `people.js`, `places.js`. The figures, moves, places and props are in them: call them, do not draw your own figure. Copy an example and change its Parts.

## Units

`const { at, line, day } = motion.page()`. All drawing is in `U`, the height of one grown figure (0.47 of the picture's short side, 0.6 in 9:16). x is counted from the middle of the stage, y UP from the ground. `at(x, y, w, h)` gives the box of a Part whose foot stands on x, y; without the rest it is a grown figure. At zoom 1 a 16:9 picture shows 1.9 U to each side of the middle, 1:1 shows 1.06 and 9:16 shows 0.83. `motion.page()` also gives `tall` (true in 9:16) and `narrow` (true in 9:16 and 1:1), for a value that has to differ: `...at(narrow ? 0.34 : 0.62)`.

## Colours

| Use | Colour |
|---|---|
| Ink: every line, every plate | `#17142e` |
| Paper: heads, words | `#fff3d6` |
| Tomato: the hero, the loud words | `#ff5436` |
| Sun: lamps, the thing they all want | `#ffc531` |
| Teal: the second person, plants | `#1fa594` |
| Wood | `#d98b4a` |
| Violet: a third person | `#8e5bd0` |
| Pink, light blue: small things only | `#f48fa6`, `#8fd3e8` |

They are `motion.C.RED`, `SUN`, `TEAL`, `WOOD`, `PINK`, `SKY`, `INK`, `PAPER`. Tomato belongs to the hero: nothing else as large in the picture has it.

**The light** is one name, called first in every Scene, and it colours the whole place: `motion.light('day')` yellow sky, `'evening'` coral, `'night'` blue, `'dark'` grey violet for when something is wrong. `motion.light('dark', 'night', k)` goes from one to the other, k 0 to 1. Change the light when the story turns: it is the strongest thing this Style can do, so once or twice in a film.

## Type

`Stick Hand` (Grandstander ExtraBold, in `fonts/`), loaded by `motion.js`.

- **The told line**: `motion.say(g, t, p['line-1'])` with a Part `{ lane: 'type', text, from, to, ...line(), color: '#fff3d6', ease: 'pop' }`. 2 to 5 words, one line to a shot, never two at once. Words between stars are loud: `'The moon *goes out*.'`, one or two of them. It starts 0.2 to 0.4 after the cut and stands at least 1.2. In the user's language. `line()` puts it where it covers nobody: low, on the ground, and in 9:16 above the heads, at 0.16 of the height, where no app lays its buttons. In a shot that has the day leaf write `...line({ leaf: true })`: in 9:16 the line then stands beside the leaf. Never lower it in 9:16: below 0.65 of the height the apps cover it, and above that are the people.
- **The day leaf**: `motion.leaf(g, t, p.day)` with a Part `{ lane: 'type', text: 'DAY\n5', was: 'DAY\n1', from: 0, to, ...day(), color: '#ff5436' }`. `was` is torn off in the first 0.7. It goes with the first shot of its day and leaves at the cut (`to`), or it lies on a head. A story without days has no leaf, or says `WEEK`, `YEAR`, `TRY`.
- **Words in the place** (a shop sign, a note): `motion.letters(g, 'BREAD', x, y, 0.12)`, one or two words.

## The cast

A person is a Part with `wear` (who it is), `color` and `acts` (what it does and when). `motion.people(g, t, p)` draws all of them.

```js
{ id: 'boss', lane: 'layout', label: 'the boss', from: 0, ...at(0.7, 0, 0.46, 1.06), facing: 'left', color: '#1fa594',
  wear: { top: 'tie', hair: 'short', glasses: true }, acts: [['fold', 0, 1.5], ['point', 1.6, 2.8, { at: 'kid' }], ['cross', 0, 4]] }
```

- `wear.top`: `scarf`, `shirt`, `coat`, `dress`, `apron`, `vest`, `tie`, or none. `color` is its colour.
- `wear.hat`: `beanie`, `cap`, `hard`, `brim`, `bow` (not on `curls`), in `wear.color` (sun when not given).
- `wear.hair`: `tuft`, `bun`, `long`, `curls`, `short`, `plait`, in `wear.hairs` (a colour). `glasses: true`, `beard: true`, `bag: '#8e5bd0'`, `wide: true`, `skin`.
- Height: the last number of `at`. A child 0.7, an old person 0.88, a tall one 1.06.
- Hero `{ top: 'scarf', hair: 'tuft' }`, grandmother `{ top: 'apron', hair: 'bun', hairs: '#dfe3f2', glasses: true }`, courier `{ top: 'shirt', hat: 'cap', bag: '#8e5bd0' }`, builder `{ top: 'vest', hat: 'hard' }`.

Each person has its own outline (hat or hair) AND its own colour, so it is known when small. Two or three to a film, four at most. The same `wear`, `color` and height in every Scene.

## The acts

`[name, from, to, { more }]`, in seconds from the Part's own `from`. Start an act before 0 when it is already going on as the shot begins. Acts of the legs follow each other and may not overlap. Everything else lies over them, and may overlap.

**Legs**. Who comes in from outside has `start` in the first of them: `['walk', 0, 1.6, { start: -1.75, to: 0.2 }]`. The box of a Part always lies in the picture, in every format: put it where the person ends up. 2.2 is outside in all of them.

| Act | Time | More |
|---|---|---|
| `walk` | 0.45 to 0.6 for each U, at least 0.6 | `to`: x, or the id of a person or thing: it stops in front of it |
| `run` | 0.35 to 0.5 for each U, at least 0.8 | `to`. Ends with a skid |
| `jump` | 0.9 to 1.4 | `to`: x, `up`: lands on this height, `high`: 0.28 |
| `sit` | from 0.8 | `seat`: height, 0.24 a chair, 0.38 a bench. From -2 to past the end: it sits all along |
| `trip` | 2.5 to 3.5; right after a `run` | `stay: true`: it lies there |
| `climb` | 0.3 for each rung | `on`: x of the ladder, `up`: height of the feet, 0 to come down |
| `push` | 0.8 to 1.2 for each U | `thing`, `to`: x of the person. Walk to the thing first |

**Upper body**, 0.8 to 2 each: `wave`, `point` (`at`), `think`, `shrug`, `celebrate`, `clap`, `talk` (`to`, `big: true` for both hands), `look` (`at`), `nod`, `shake`, `type` (`at: [x, y]` of the keys), `facepalm`, `fold`, `gasp`, `idea`. `at` and `to` take an id, `[x, y]`, or `'us'` for the one who watches.

**Things**: a thing is a Part with `thing`, and its box says how large it is and where it lies.

```js
{ id: 'loaf', lane: 'layout', label: 'the loaf', from: 0, ...at(-0.4, 0, 0.26, 0.2), thing: 'box', color: '#d98b4a' }
```

- `pick` 0.9, `put` 0.9 (`to`: x or `[x, y]`, `turn`), `throw` 1 (`to`: x or an id, `high`, `spin`), `lose` (it slips out of the hands), `catch` 0.8, all with `thing: 'id'`.
- `['carry', 0, 0, { thing }]`: has it from the start. `how`: `'hand'` (under 0.17 wide), `'chest'`, `'over'` the head, `'side'`.
- **Handing over**: `give` (`thing`, `to: 'id'`) of 1.2, and the other one's `take` of 1.1 that starts 0.25 later. They stand 0.66 apart: `walk` with `to: 'id'` stops there by itself.
- **Throwing over**: the `catch` starts 0.3 to 0.5 after the thing has left the hands, which is in the middle of `throw` and at the start of `lose`.

**Feelings**, over anything, as long as they last: `flat`, `happy`, `sad`, `scared`, `cross`, `tired`, `proud`, `surprised`. After the last one ends the face is mildly pleased, so let the last feeling run past the end of the Scene.

`['turn', 1, 1, { to: 'left' }]` turns round. Walking, giving and pointing turn by themselves.

**Marks**, one at a time, 0.6 to 1.2: `motion.mark(g, t, p, 'kid', '!', from, to)`, also `'?'`, `'sweat'`, `'lines'`, `'zzz'`. `motion.puff(g, x, 0, t - 1.6)`: dust where something heavy landed at 1.6. Both inside the cast function.

**Two that play together**: one acts, the other sees it. The answer (`look`, then a feeling) comes 0.15 to 0.3 after the thing happened, never at the same moment. While one moves, the other is nearly still.

## Layout

- The cast stands on y 0, between x -0.9 and 0.9 to be seen in every format.
- **The camera** is Parts on the lane `camera`; the last one that is on counts, so a new one is a hard cut. `see: [x, y]` is what lies in the middle, `zoom`, `push` 0.04 to 0.08 (it creeps nearer, always), `hits: [[1.62, 0.02]]` a knock.
- `who: 'kid'` follows a person's head, and `see` is then counted from it. The figure stands at the right of the middle: `see: [-0.02, -0.06]` to `[-0.2, 0.1]`, so that the told line has the left.
- Three sizes: wide 0.95 to 1.15 with `see: [x, 0.8]`; two together 1.6 to 1.75 with `see: [the middle between them, 0.66]`; close 2 to 2.4 with `who`, the head is then half as high as the picture.
- No head under the leaf or the told line, no line over hands or somebody who lies on the ground, no leaf over the sun, the moon or a lamp.

### 9:16 and 1:1

They are laid out for themselves, and most of it happens without you. In 9:16, from the top: the told line and the leaf from 0.16 to 0.26 of the height, then the sky or what is tall, then the people, whose feet stand at 0.72 to 0.75, then a band of ground with a thin edge of grass, which the apps cover.

- A shot with `see` finds the people in it by itself and comes as near as they allow: two of them fill the width. When a thing has to be in it too, say so: `narrow: { fit: [-0.44, 1] }` is the stretch of the stage from left to right, at most 1.7 wide in 9:16.
- A shot with `who` puts that one near the middle. The same `zoom` as in 16:9, 2 to 2.4, makes a real close-up.
- **A way longer than 1.7** (a run, a throw) does not fit: follow the thing that matters. `narrow: { who: 'bulb', stand: true, zoom: 1 }`; `stand` keeps the ground in the picture.
- Two that sit or talk stand 0.55 to 0.75 apart there: `at(narrow ? 0.34 : 0.62)`.
- **Use the height**: a ladder, a tower, a tall tree, the moon with somebody under it. For the wide shot of it `tall: { see: [x, 1.3], zoom: 0.68 }` shows 3.1 U from the ground up. When its top needs the place of the line, the line stands beside it: `...line(), ...(tall && { y: 640, w: 420 })`.
- `high` of `motion.page()` is the height for a sun or moon: clear of the line. In 9:16 it stands between the heads, at x near the middle of the shot, 0.16 to 0.2 in size.
- `narrow: {}` counts for both, `tall: {}` for 9:16 alone and goes over it. A place takes them too: `{ shop: 'BREAD', shopAt: 1, narrow: { shopAt: 0.53 } }`.
- A sign is whole in the picture, or not in it.

## Places

`motion.place(g, t, cam, name, { what differs }, () => { the cast and what stands among it })`.

| Name | What differs |
|---|---|
| `street` | `shop: 'BREAD'` its sign, `shopAt`, `front: { inside }`, `lampAt`, `lamps` 0 to 1, `crowd` (how many go by), `crowdAt: [x, x]` where they are, `glow` of the windows, `sky`, `stars` |
| `park` | `treeAt`, `benchAt`, `bench: false`, `crowd`, `crowdAt`, `sky` |
| `hill` | `sky`, `stars`, `glow` |
| `bedroom` | `wall`, `floor`, `windowAt`, `bedAt`, `sky`, `stars` |
| `office` | `wall`, `floor`, `crowd` (0; 1 or 2 for a wide shot). Put desks in yourself |
| `shop` | `wall`, `floor`. Put the counter in yourself |

`sky` is a function that draws the sun or the moon: `() => SET.sun(g, x, y, 0.2, t)`, `SET.moon(g, x, y, 0.24, 1)`; y is `high`, out of `motion.page()`. Nobody who goes by is behind a head: with `crowdAt` they start 0.8 or more beside the act.

What stands about is in `motion.SET`, first `g`, then x, then y where it can hang or stand anywhere: `desk(g, x)`, `laptop(g, x, 0.425)`, `chair(g, x)`, `bed(g, x)`, `counter(g, x)`, `bench(g, x, 0, w)`, `ladder(g, x, 0, top)`, `shelf(g, x, y)`, `picture(g, x, y)`, `lamp(g, x, y)`, `plant(g, x, 0, h, t)`, `rug(g, x)`, `tree(g, x, 0, h, t)`, `bush(g, x)`, `fence(g, x0, x1)`, `lamppost(g, x)`. Behind the people: draw it before `motion.people`. In front of their legs, like a desk or a counter: after.

A person on a chair: the chair 0.19 behind its x. The desk's middle 0.49 before it, `type` at `[x + 0.39, 0.45]`. The laptop shines on whoever is before it: `laptop(g, x, 0.425, 1, 0)` turns it off when they get up. Nobody walks through furniture: who gets up from a desk leaves to the other side, or the next shot begins somewhere else.

**Any other place** is built from five depths, each with one job. Leave none out:

```js
cam.layer(g, 0.05, () => SET.sky(g))
cam.layer(g, 0.12, () => SET.sun(g, 0.1, high, 0.18, t))
cam.layer(g, 0.35, () => SET.hills(g, 0.42, motion.L().far, 3))        // far: one flat shape, light.far
cam.layer(g, 0.6, () => { /* middle: 3 to 6 simple shapes, light.mid, and motion.crowd(g, t, { n: 2 }) */ })
cam.layer(g, 1, () => { SET.ground(g); /* 2 or 3 large things that say where we are */ motion.people(g, t, p) })
cam.layer(g, 1.45, () => SET.leaves(g, t))                             // before the lens: dark, at the lower edge
```

Indoors `SET.wall(g, wall, floor)` takes the place of the first four, with one `SET.window(g, x, y, w, h, () => ...)` to the outside. The place is known by one large thing that is found nowhere else (a boat's mast, an oven, a blackboard), at least 0.8 high, drawn by you. Draw everything on the ground down to y -2.6, or 9:16 shows its lower edge. The sun or the moon is not on the side where a close-up has its head. Something in it always moves a little. Leave 1 U free where they act.

**Any other thing**, small or large: `motion.shape(g, points, { fill, w })`, `motion.box(g, x, y, w, h, { fill })`, `motion.oval(g, x, y, rx, ry, { fill })`, `motion.stroke(g, points, { w })`. One outline of 0.026, one flat colour out of the table, two or three lines inside at 0.013 to 0.018, no more. Shade only by `motion.dots`. It is known by its outline alone: look at it once in black. As a thing for the hands it is a function in the Part: `thing: (g, w, h, color, t) => ...`, drawn round 0, 0 in a box w by h. A thing that matters is drawn larger than it is, 0.2 or more. When points move, give `seed: 7`, any number of its own, or the line flickers.

Ready for the hands: `box`, `crate`, `bulb`, `ball`, `cup`, `phone`, `book`, `letter`, `gift`, `flower`, `coin`, `sign` (with `text`), `torch`, `bag`.

## Motion

All of it comes from t. What the helper does by itself: a dip before every large move (0.1 to 0.3), a little too far and back, the head 0.07 behind the body, the arms 0.04 behind the legs, scarf and plait last, breath and blinks, marks of the brush behind what flies.

- What it cannot know is timing. Give every move room: 0.3 of stillness before a fall or a surprise, 0.5 after it.
- One large move at a time in the picture.
- A light that fails flickers: 0.07 off, 0.09 on, 0.06 off, 0.08 half, then off for good. No flash to white, no faster than that, once in a film.
- Hold the last pose. Nobody goes back to rest before the cut.

## Pace

18 to 25 s, 4 to 6 Scenes, 2 shots to a Scene. A shot is 1.5 to 4 s and something changes in each.

1. Within the first 1.5: it goes wrong.
2. Nobody does anything, or it gets worse. Somebody gets the one thing that helps.
3. A slip, in the evening light. The fastest Scene, then a close-up that stands still.
4. About two thirds in, the largest picture: it works. The light changes, then a wide shot of all of it.
5. A short end, that takes up the first Scene again: the same thing happens once more, or somebody has changed places.

The line says less than the picture, or the opposite of it: `It goes *very well*.` while he falls. Never both the same.

**When the user brings a recording of their voice** it leads. Read its sentences in `says` of `.kapecut/film/clips.json`: one shot for each sentence, two when it is longer than 4 s, and every cut lies between two sentences. The act that shows the sentence starts on its most important word, so begin it 0.2 before. Leave the told line out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fff3d6", "ground": "#17142e", "accent": "#ff5436" }`. The leaf stays. Nobody in the picture `talk`s on the voice, except the one who is quoted.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each landing, catch, click and torn leaf.

## Avoid

- A figure alone on an empty ground.
- A person who only stands and waves. Give it a thing to do with its hands.
- A gradient, a soft shadow, a thin grey line, a second typeface.
- More than three people who move, more than one mark at a time.
- Blood, weapons, somebody hurt for the joke. A fall is funny because they get up, or because the thing is safe.
- A change of clothes between Scenes.
- Words that say what we see.
- A shot in 9:16 that is only the middle of the wide one, or half of whose height is ground.

## The examples

One story: the moon goes out, and somebody has to change the bulb.

- `examples/scene-1.html`: bedroom at night. A light that fails, sitting and typing, a close-up with a shrug.
- `examples/scene-2.html`: a dark street with a shop. A walk to somebody, a thing handed over.
- `examples/scene-3.html`: a park in the evening. Run, trip, the thing flies, a jump and a catch.
- `examples/scene-4.html`: a hill. Pushing, climbing, a shot that follows, the light comes on, the widest shot.
- `examples/scene-5.html`: the same hill by day. Two on a bench, the end that starts it all again.
