# Day by Day

The viewer is the hero: "you" in a yellow cap, a white head on a thin body. The day stands in the corner. A normal job turns into a problem on day 1, and a jump to a much later day shows what it did. Everything is told with things: a clock, a pipe, a gauge, a key.

Before any code, write down: the place, what locks or breaks, the one thing that helps, what it costs, and the choice we stop at.

**Only a few words from the user.** Ask what could go wrong at the place they name, and which two things the hero could pick. Speak to "you", in the past or the present, never both.

A Scene loads four scripts, in this order: `kc-parts.js`, `pen.js`, `motion.js`, `places.js`. Copy an example and change it.

## Units

480x270 when the picture lies. 9:16 sees x 105 to 375 and y -105 to 375 of the same place, so walls and floors go on above and below. `const { a, tall, film } = motion.page()`, then `const set = places()`. `a` is the pen: `p` a shape of points, `b` a box, `o` an oval, `l` a line, `c` a curve, `sign` printed words, `at(x, y, size, radians, draw)`. Its colours are hex without the `#`, and its straight lines are never quite straight.

## Colours

| Use | Colour |
|---|---|
| Water, night | `#8ec8c4` to `#3c7480`, at night `#315363` |
| Metal walls | `#445c60` to `#6f7669` |
| Wood | `#ab7f52`, dark `#4e3a34` |
| Floor | `#cdb797`, at night `#9a998c` |
| The hero: cap, coat | `#e9aa39`, `#328989` |
| Danger: red | `#c3452a` |
| Paper, clock, gauge | `#ffefcf` |
| Lines | `#201712`, 1 to 2.6 units |

Day is warm, trouble is blue green. Red is only for what can go wrong. The corners of the picture are darker and there is a little grain; `film` does both.

## Type

- Captions are drawn by hand from strokes in `pen.js`, capitals only: a Part `{ lane: 'type', text, from, to, ...told(), color: '#22151b' }`, 12.4 units high with a pale glow, one line at the bottom; 13.6 units in 9:16. A line break in the text makes two lines.
- 2 to 5 words. Cut a sentence where the voice breathes: "You took the closing shift" / "at the aquarium."
- Accents work. A letter the hand does not know is set in the print face, so use the examples' alphabet where you can.
- Signs in the picture: `Day by Day` (Archivo Black, in `fonts/`), one or two words: CLOSED, EXIT, AIR.
- The day: `day(1)` as a Part and `film(1, ...)`. It changes only at a cut.

## The cast

`pen.person(name, x, y, size, pose)`: x, y is the ground, size 1 is 115 high. `motion.stand(x, y, size, [x, y, size])` gives a Part its box, the list is for 9:16; `motion.who(part)` reads it back.

- `CAST` in `pen.js`: `you`, `june`, `old`, `driver`, `red`, `green`, `plum`. A new one is a line with `hat` or `hair`, `skin`, `coat`.
- `pose`: `d` -1 looks left, `walk` the steps gone, `lean`, `tilt`, `mood` (line, oh, smile, tense), `look`, `blink`, `near` and `far` for the wrists, `held` for what is in the hand.
- `you` never talks. The face changes late and little: a line, then a small o.

## Layout

- One thing in each picture. A close thing fills half of the height: clock 70 units round, gauge 87.
- People whole at size 1.3 to 1.5; a face at 2.6 to 3.6, cut at the waist.
- Those in the back are half as large, stand on the far edge of the floor, and move less.
- The lowest fifth is for the caption, the top left for the day.
- 9:16: two things one above the other, a face in the middle at 2.5 to 3.1, the day lower, under the app's own buttons.

## Motion

- Every shot goes in by 4 to 6 in 100, evenly, and stands on the last frame.
- A walk is a step in 0.7 s. An arm goes to its thing in 0.3 s, the thing answers at once, the arm goes away again.
- Sound shows as two pairs of thin arcs that fly off in half a second. Then nothing moves.
- Order of a shock: the thing, a cut to the face, the eyes, then the mouth.
- Water, fish, needles and lights never stop.

## Pace

About 27 s, 6 Scenes, a cut every 1 to 1.75 s; only the first shot stands for 3.

1. Day 1. A normal job, the hour.
2. It ends as always. One act of the hero.
3. It goes wrong, in three pictures, each larger than the one before.
4. Many days later. The new rule: what is heard, what it means.
5. Today the rule breaks.
6. What is left, two things to pick from, the hero's look. Stop there.

**When the user brings a recording of their voice** it leads: one caption for each sentence of `says` in `.kapecut/film/clips.json`, a cut in every pause, a knock or a click in the silence after its sentence. Leave the captions out then: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#22151b", "ground": "#fffaf4", "accent": "#c3452a" }`.

## Avoid

- Blood, bodies, monsters in full view.
- Explaining the danger in words when a gauge can fall.
- A second hero in the same picture as `you` before the story needs them.
- Smooth, perfect lines, white grounds, shaking cameras.
- Answering the last question.

## The examples

One story: the closing shift at an aquarium.

- `examples/scene-1.html`: the hall, a bucket, six o'clock.
- `examples/scene-2.html`: the doors close, the lock is pressed.
- `examples/scene-3.html`: a screen, water at the exit, the way home goes under.
- `examples/scene-4.html`: day 29, two knocks on a pipe, a small smile.
- `examples/scene-5.html`: tonight only one knock comes.
- `examples/scene-6.html`: the air, a key or a hammer, a last look.
