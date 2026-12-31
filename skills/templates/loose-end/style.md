# Loose end

White lines on black, never still, and one yellow thing that is not a person: the thought. It pops out of an ear, hops, grows when it is looked at, rolls over the roofs, and comes undone when somebody pulls its loose end. The people are all white. Only the thought has a colour.

Before any code, write the story in one sentence: what does the thought want to be, what makes it larger, and what is its loose end? Then one thought per shot.

**Only a few words from the user.** Make the subject the thought: an unread message, a price, a first day at work, one more biscuit. Scene 1 it comes, Scene 2 it grows, Scene 3 it chases, Scene 4 the one small thing that undoes it, Scene 5 how large it really was. The loose end is something the viewer can do. Name no real person or brand.

A Scene loads five scripts, in this order: `kc-parts.js`, `motion.js`, `rig.js`, `people.js`, `places.js`. Figures, moves, places and the thought are in them: call them, do not draw your own figure. Copy an example and change its Parts.

## Units

`const { at, line } = motion.page()`. All drawing is in `U`, the height of one figure (0.47 of the picture's short side, 0.6 in 9:16). x is counted from the middle of the stage, y UP from the ground. `at(x, y, w, h)` is the box of a Part whose foot stands on x, y. At zoom 1 a 16:9 picture shows 1.9 U to each side of the middle, 1:1 shows 1.06, 9:16 shows 0.83. `motion.page()` also gives `tall` (9:16), `narrow` (9:16 and 1:1), `half` (half the picture's width in U) and `high` (a height for sun and moon clear of the line).

## Colours

| Use | Colour |
|---|---|
| Ground, and the inside of everything | `#0b0b0f` |
| People, things, words | `#f6f4ee` |
| The thought, the loud words | `#ffe03d` |
| The far arm and leg | `#8d8d99` |
| Middle, far, sky | `#868692`, `#55555f`, `#3c3c47` |

What is far away is a darker line, and that is the only sign of distance. The layer sets it: draw at a depth and leave `color` out. Yellow is the thought, its thread and the loud words, nothing else: no yellow lamp, no yellow window. Another subject may change the yellow to one other light colour, in all Scenes (`color` of the Part `idea`, `loud` of each line).

## Type

`Loose Hand` (Shantell Sans ExtraBold, in `fonts/`), loaded by `motion.js`. No plate behind it: black is empty.

- **The told line**: `motion.say(g, t, p['line-1'])` with a Part `{ lane: 'type', text, from, to, ...line(), color: '#f6f4ee', ease: 'pop' }`. 2 to 5 words, one line to a shot, never two at once. Letters fall into place 0.02 apart. Words between stars are yellow and larger: `'Find the *loose end*.'`. It starts 0.15 to 0.4 after the cut, stands at least 1. In the user's language. `line()` is under the ground line, and in 9:16 above the heads, at 0.15 of the height. Never lower it there.
- `hits: [[4.98, 0.5]]` in the Part shakes the letters, at a time of the Scene. Give one whenever something heavy lands: the words belong to the place.
- **The large word** that stands in the place, 0.6 to 0.9 high: `motion.stand(g, t, { text: 'RUN', x, y, size, from, knock: (i, x) => when })`. 2 to 5 letters. `knock` gives the second at which each letter is hit, and it flies. Once in a film.
- **Words on things** (a clock, a sign): `motion.letters(g, '3:07', x, y, 0.16)`.

## The thought

```js
motion.thought(g, t, { x, y: r, r, turns: 6 + r * 26, sq, roll, look: [0.8, 0], cross: 0, open: 1, end: [[x + r, 2 * r], [x + r * 1.4, r * 2.3]], color: p.idea.color })
```

- `r`: 0.08 to 0.1 on a lead or a bed, 0.4 to 0.7 when it is a problem, 0.9 to 1.2 when it is all there is. `turns` goes with it: 6, 20, 40.
- `end` is the loose end. It is ALWAYS there, small, in every shot: at the end somebody pulls it.
- It moves like something with weight: `const { y, sq } = motion.hop(t, 0.46, 0.17)` hops every 0.46 s. When it is large it rolls: `roll: -x / r`.
- It grows by `motion.spring(t - when, 130, 10)`, always past its size and back, 0.1 to 0.2 after a look.
- Its eyes look at the one it belongs to. `cross` 0.7 when it chases, 0 when it is only a thought.
- `motion.twang(x0, x1, y, s)`: the thread, pulled tight s seconds ago.
- It is a Part with `thing: () => {}`, so that it can be moved and made larger by hand: read `motion.spot(p.idea)`.

## The cast

A person is a Part with `wear` and `acts`. `motion.people(g, t, p)` draws all, `motion.people(g, t, p, ['kid'])` one.

```js
{ id: 'her', lane: 'layout', label: 'the calm one', color: '#f6f4ee', wear: { top: 'dots', hair: 'curls' }, from: 0, ...at(0.7), facing: 'left', acts: [['walk', 0, 1.6, { start: 1.7, to: 0.4 }], ['happy', 0, 9]] }
```

- `wear.top`: `stripes`, `dots`, `solid` (a white coat), `tall` (upright lines), or none.
- `wear.hat`: `nightcap` (its tip swings), `cap`, `brim`, `bobble`. `wear.hair`: `curls`, `bun`, `spikes`, `long`.
- Height: the last number of `at`. A child 0.72, a tall one 1.06.
- Nobody has a colour, so each has an outline AND a pattern of their own. Two to a film, three at most. The same in every Scene.

## The acts

`[name, from, to, { more }]`, in seconds from the Part's own `from`. Acts of the legs follow each other and may not overlap. All else lies over them.

**Legs**. Who comes in from outside has `start` in the first: `['walk', 0, 1.6, { start: -1.75, to: 0.2 }]`. The box of a Part lies in the picture in every format.

| Act | Time | More |
|---|---|---|
| `walk` | 0.45 to 0.6 for each U, at least 0.6 | `to`: x, or an id: it stops in front of it |
| `run` | 0.25 to 0.5 for each U, at least 0.8 | `to` |
| `jump` | 0.75 to 1.4 | `to`, `up`: lands on this height, `high` |
| `sit` | from 0.8 | `seat`: 0.06 the ground, 0.24 a chair, 0.38 a bench |
| `lie` | all along | `bed`: its height, `up`: the second of the act at which it sits up. From -9: `up: 12.6` is second 3.6 of the Scene |
| `trip` | 2.5 to 3.5, right after a `run` | `stay: true` |
| `climb` | 0.3 for each rung | `on`: x of the ladder, `up` |
| `push` | 0.8 to 1.2 for each U | `thing`, `to` |

**Upper body**, 0.8 to 2 each: `pull` (`at: [x, y]`, hand over hand), `wave`, `point` (`at`), `think`, `shrug`, `celebrate`, `clap`, `talk` (`to`, `big: true`), `look` (`at`), `nod`, `shake`, `type` (`at`), `facepalm`, `fold`, `gasp`, `idea`. `at` and `to` take an id, `[x, y]`, or `'us'`.

**Things**: a Part with `thing`: `ball`, `box`, `cup`, `book`, `phone`, `letter`, `bag`, `umbrella`, or a function `(g, w, h, color, t) => ...` round 0, 0. `pick` 0.9, `put` 0.9 (`to`), `throw` 1 (`to`), `catch` 0.8, `lose`, `['carry', 0, 0, { thing }]`; `give` (`thing`, `to`) of 1.2 with the other's `take` 0.25 later.

**Feelings**: `flat`, `happy`, `sad`, `scared`, `cross`, `tired`, `proud`, `surprised`, `asleep`. The last one runs past the end of the Scene.

**Marks**: `motion.mark(g, t, p, 'kid', '!', from, to)`, also `'?'`, `'lines'`, `'sweat'`, `'zzz'`. One at a time. `motion.puff(g, x, y, t - when, hard)` where something landed.

## Layout

- **The ground line runs from edge to edge in every Scene, at the same height**: it goes on over the cuts. Under it there is only black and the told line.
- The camera is Parts on the lane `camera`; the last one that is on counts. `see: [x, y]`, `zoom`, `push` 0.05 to 0.08, `hits: [[0.5, 0.03]]` a knock. `who: 'kid'` follows a head and `see` is then beside it.
- Wide 0.95 to 1.15 with `see: [x, 0.82]`, two together 1.3 to 1.6, close 1.8 to 2.5.
- 9:16 and 1:1 are laid out for themselves: `narrow: { fit: [-1, 0.62] }` is the stretch of the stage that must be seen, at most 1.95 wide in 9:16; `narrow: { see, zoom }` for a close shot; `tall: {}` for 9:16 alone. The feet stand at 0.72 to 0.75 of the height there, the thought may be as high as 2 U, and houses 1.3 to 2.
- The thought is never before a face, and a face is never under the line.

## Places

No ready names: a place is four layers, each with a job. All of `motion.SET` takes `g` first.

```js
cam.layer(g, 0.12, () => SET.moon(g, 0.4, high, 0.14))
cam.layer(g, 0.35, () => SET.town(g, { seed: 3, low: 0.8, high: 1.35, wide: 0.42 }))
cam.layer(g, 0.6, () => { SET.town(g, { seed: 8, low: 0.5, high: 0.85, gap: 0.5 }); motion.crowd(g, t, { at: [-1.5, 1.35] }) })
cam.layer(g, 1, () => { SET.house(g, -1.45, 0.86, 1.25, 4, { door: true, sign: 'TEA' }); SET.ground(g); motion.people(g, t, p) })
```

- Outside: `sun(g, x, y, r, t)`, `moon`, `stars(g, t, n)`, `cloud(g, x, y, k)`, `bird(g, x, y, t)`, `town`, `house(g, x, w, h, seed, { door, sign })`, `tree(g, x, y, h, t)`, `lamppost(g, x, h)`, `cat(g, x, y, t)`, `roofs(g, [{ x0, x1, y, chimney: [[x, h]], mast }])`.
- Inside: `bed(g, x, w, h)`, `blanket`, `table(g, x, h)`, `clock(g, x, y, '3:07')`, `window(g, x, y, w, h, () => outside)`, `curtain`, `picture`, `shelf`, `lamp`, `plant`.
- **The dark** (Scene 4) is the one place with nothing in it, because the thought is all there is. Once in a film.
- Anything else: `motion.shape(g, points)`, `box`, `oval`, `stroke`, `hatch` for shade. One line of 0.021, inside lines 0.011 to 0.016. Known by its outline alone. Points that move need `seed: 7`, any number of its own.
- **A place draws itself**: `motion.sketch(t / 0.75, 40, () => { ... })` round the things that stand, 40 being about how many lines there are. In the first 0.8 after a cut, never on people.

## Motion

- Every line is drawn anew 12 times a second. That is what makes it alive: do not add shaking.
- **Fast moves are blurred for real**: `motion.film(draw, [[1.2, 1.4, 5]])` draws each Frame of that stretch 5 times over the time a shutter is open. Give a stretch for every jump of the thought and every run, 4 to 6 drawings. Not for a whole film: it costs time.
- 0.3 of stillness before something large happens, 0.5 after it.
- One large move at a time. While the thought moves, the person is nearly still, and the other way round.

## Pace

18 to 25 s, 4 to 6 Scenes. A shot is 1.2 to 4 s.

1. Quiet. Within 2 s the thought is there.
2. It grows, three times, each time by more.
3. The chase: one shot, the fastest.
4. Two thirds in: silence, then the loose end. The undoing is the largest picture of the film: it begins slowly and ends all at once.
5. The first picture again, one thing changed.

**When the user brings a recording of their voice** it leads. Read its sentences in `says` of `.kapecut/film/clips.json`: one shot for each sentence, two when it is longer than 4 s, and every cut lies between two sentences. The thought grows on the word that names the problem, and he pulls on the word that solves it. Leave the told line out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#f6f4ee", "ground": "#0b0b0f", "accent": "#ffe03d" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each.

## Avoid

- A second colour, a grey fill, a glow, a gradient, a soft shadow.
- A thought without a loose end, or one that is beaten with force. It is undone, not hit.
- A place whose lines cross behind a face: leave 0.5 U of black round a head that acts.
- Words that say what we see.
- A thought that is explained. Nobody says what it is called.

## The examples

One story: a small thought at 3:07 in the morning.

- `examples/scene-1.html`: a bed. Lying, sitting up, the thought winds itself up out of a thread.
- `examples/scene-2.html`: a street that draws itself. It grows with each look; somebody else has one on a lead.
- `examples/scene-3.html`: over the roofs. Run, jump, a large word that is knocked down, blur all along.
- `examples/scene-4.html`: the dark. Sitting down, pulling, the thought comes undone to one line.
- `examples/scene-5.html`: the bed again, drawn on the line that is left.
