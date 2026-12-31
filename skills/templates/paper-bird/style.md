# Paper Bird

Everything is cut out of card: a figure with a round disc for a head and thin dark strips for limbs, a red letter, a small town in the snow. It is moved by hand, a little at a time, and nothing is quite smooth.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over photographed-looking places of paper. It keeps the figure, the letter, the bird and the steps; light on the card and the turn of the disc are simpler. Say so if the user asks for the clip exactly.

Before any code, name the small task, what is in its way, and the one paper thing that does what nobody expects. It must come out of something that was there from the start: here the letter itself.

**Only a few words from the user.** Take the task and the surprise. The figure tries, waits, looks up, and then it happens.

A Scene loads `kc-parts.js`, `motion.js`, `paper.js`, in this order, and ends with `window.ready = motion.ready(motion.load('door', 'window'))`. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Evening sky | `#4d5a94`, at the houses `#d99a8c` |
| House close to us, houses far away | `#5b7fa6`, `#a58fb0` |
| Snow, in the shade | `#f6f4f2`, `#b9b6c4` |
| Windows | `#ffcf7a` |
| Letter and bird, light to dark | `#f58d74`, `#e8664f`, `#c0412f` |
| Seal | `#f1dc9a`, `#7c5f28` |
| Head, its cut edge | `#f3dfb1`, `#b98550` |
| Limbs, their edge, face | `#4b4441`, `#85776c`, `#3a302b` |

Cold colours for the place, yellow for warm rooms, one red thing. Every piece shows a lighter or darker cut edge and has a shadow 9 px beside and 12 px below it.

## Type

- The sample has no words. If the film needs one, it is cut out of card too: `#f3dfb1` on `#5b7fa6`, one or two words, 90 px high, as a sign on a house.
- Spoken words are KapeCut's captions: `#f6f4f2` on `#3a302b`, 48 px, at most 7 words, in the low sixth.

## Layout

- 1920x1080. `picture('door', -x, -y, 2248)` and `picture('window', -x, -y, 2102)` are larger than the page: x up to 320, y up to 260 and 330. A lower y looks higher up.
- The figure stands on the left, its disc 274 px wide at x 500 to 800; what it wants to reach is on the right at x 1300.
- The letter is 255 px wide and always in the hands or on the way to them. The bird is 400 px wide.
- Air over the figure, as the story goes up.
- Only 16:9: the places are no taller. For another place ask the user for a picture in this hand: a model of card, evening, soft far away.

## Motion

- `paper.steps(t)` gives time in twelfths of a second: use it for all that is made of paper. Only the camera uses t itself.
- `paper.figure` is placed by the neck; the hands are places in the picture. `turn` of the disc: 1 to us, 0.3 from the side, below 0 its back. It turns in three or four steps, never through a blend.
- It walks 2 steps a second, 90 px each way.
- `paper.bird`: wings go 1, -1, 1 within 1.1 s; in the hand they hardly move.
- The camera rises 260 px in 1.6 s when something is up there, and rests at least 1 s before and after.
- Snow hangs behind the figure, 22 pieces, 70 to 140 px a second.

## Pace

15 s, 3 Scenes: 6.5 s for the task and the thinking, 6 s for the surprise, 2.5 s for the smile.

The thinking is worth its time: 1 s of a tilted head, a look up, then the idea. A longer film adds one more try that fails, 4 s.

**When the user brings a recording of their voice** it leads: the walk under the first sentence, the tilted head in its pause, the bird on the word that turns the story. In `project.json`: `"captions": { "color": "#f6f4f2", "ground": "#3a302b", "accent": "#e8664f" }`.

## Avoid

- Smooth, rubber movement: paper is stiff and only turns at its pins.
- More than one red thing.
- Things that appear from nowhere: they are folded, opened or cut out of what is there.
- Real post signs and names on houses.
- A face with more than two dots, two brows and a mouth.

## The examples

- `examples/scene-1.html`: the walk, the box under snow, the idea.
- `examples/scene-2.html`: the letter opens, a bird flies in at the window.
- `examples/scene-3.html`: the letter falls on the box, it laughs and waves.
