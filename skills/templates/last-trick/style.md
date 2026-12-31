# Last Trick

Two people with big round white heads, thin black arms and pale gloves, on a small theatre stage. One of them promises something large. It fails, it fails again, and then the other one does it better. The camera goes to a face each time nothing happens.

Before any code, write the joke in three lines: the promise, the silence, the turn. If the turn needs a sentence of explanation, take a simpler one.

**Only a few words from the user.** Find the one who promises and the one who has seen it before. The one who promises tells the story.

A Scene loads four scripts, in this order: `kc-parts.js`, `actors.js`, `motion.js`, `stage.js`. Copy an example and change it.

## Units

1280x720 when the picture lies. 9:16 sees x 280 to 1000 and y -280 to 1000 of the same stage, so two people still fit side by side. `const { tall, film } = motion.page()`, then `const set = stage()`.

## Colours

| Use | Colour |
|---|---|
| Night behind the stage | `#3f4688` |
| Curtains, garland | `#8e1626`, folds `#4f0c31` |
| Floor, ledges | `#8d7b5c`, `#9b6a35` |
| The one who promises | `#7b4a96`, belt `#8a4d23` |
| The other one | `#e08a33`, scarf `#cf2030`, band `#e6cd35` |
| Heads | `#ffffff`, shade `#d9d2ea` |
| Gloves, wand tip | `#fbeed5`, `#fbf052` |
| Lines | `#241a22`, 5 to 7 units |

The heads are the brightest thing in every picture. Yellow is only light: the wand, the lamps, the bulbs. Each round thing has a soft shade, and each head one heavy side.

## Type

`Last Trick` (Archivo Black, in `fonts/`), loaded by `motion.js`.

- A caption is a Part `{ lane: 'type', text, from, to, ...told(), color: '#fffdf9' }`: 57 units high, white with a thick dark edge, one line, low in the middle; 50 units in 9:16, two lines with a line break.
- 2 to 6 words. A short sentence alone for each fail: "Nothing."
- No signs and no other words in the picture.

## The two

`cast.person(name, x, y, size, pose)`: x, y is the floor, size 1 is 700 high; on this stage 0.59. `motion.stand(x, y, size, [x, y, size])` gives a Part its box, the list is for 9:16, and `motion.who(part)` reads it back.

- `PEOPLE` in `actors.js`: `showman` (top hat, purple), `helper` (bun, orange). For somebody else write a `suit` and something for the `top` of the head, and leave the head round.
- `left`, `right`: the gloves, counted from the neck, y down: `[112, 172]` hangs, `[200, 80]` points, `[150, -60]` is up. `motion.reach(who, [x, y])` gives the numbers for a place in the picture, so two hands can hold one thing.
- `wand: { hand, r }`, `lean`, `tilt` in radians, `sink` for soft knees, `pop` for a small stretch.
- The face `m`: `eyes` (dot, lid, round, laugh, shut, squeeze), `mouth` (grin, smirk, flat, down, oh, teeth), `look` [x, y], `brow` -1 to 1. Change it with `held`: at once, no way between.
- `lid` with `flat` is the face for a fail. Keep it for that.

## Layout

- Always the same two places: 485 and 874. Who speaks stands left.
- Whole stage at zoom 0.8 to 1.1; two from the waist at 1.5; one face at 2.1 to 3.
- A face stands a little off the middle, with room on the side it looks to.
- 9:16: zoom 1 for both, 1.5 to 2 for a face; the audience fills the lower third.

## Motion

- The camera is the comedian: it goes in slowly while nobody moves, and jumps out when something happens.
- A wave: 0.3 s back, 0.12 s forward, then hold. The second one is larger: bent knees, hat over the eyes, a leaning camera (`roll` 0.1).
- After each wave at least 1.2 s in which only an eyelid moves.
- What is handed over stands still in the middle for 0.4 s with both hands on it.
- A puff takes 0.75 s; confetti flies out fast and falls slowly.

## Pace

20 s, 5 Scenes, a cut every 0.6 to 1.6 s, but every silence longer than the words before it.

1. The promise, with both of them glad.
2. First try. Her face.
3. Second try, with all he has. His face.
4. The thing changes hands. The answer.
5. What is left, then the applause.

**When the user brings a recording of their voice** it leads: one caption for each sentence of `says` in `.kapecut/film/clips.json`, each fail in the pause after its sentence, and the pause made longer in the picture, never filled. Leave the captions out then: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fffdf9", "ground": "#1a1420", "accent": "#fbf052" }`.

## Avoid

- Both of them acting at the same time.
- A laugh before the turn, or a face that explains it.
- Empty grounds, thin lines, small heads.
- A third person who speaks.
- More than one leaning camera in a film.

## The examples

One story: a magician, an assistant and a wand.

- `examples/scene-1.html`: the promise, the camera goes over to her.
- `examples/scene-2.html`: the first wave, nothing.
- `examples/scene-3.html`: the second wave, still nothing.
- `examples/scene-4.html`: she takes the wand, he goes up in a puff.
- `examples/scene-5.html`: his hat, a bow, the house stands.
