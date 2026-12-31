# Night Shift

One lanky figure in ink, a round pale head on a thin body, alone at work on a night when something is not right. Everything is dark blue and brown. The only warm thing is the lamp in their hand, and the story happens where its light ends.

Before any code, write down four things: the job, the rule of the job, the first small sign, and how it is answered. Fear comes from what we nearly see. Nobody is hurt in the picture.

**Only a few words from the user.** Find the night in their subject: who is awake, what they guard, what should not be there. Tell it in the first person, past tense, in very short sentences.

A Scene loads five scripts, in this order: `kc-parts.js`, `figure.js`, `motion.js`, `train.js` (the place), then its own. Copy an example and change it.

## Units

1600x900 when the picture lies. 9:16 sees x 350 to 1250 and y -350 to 1250 of the same place, so a wall must go on above and below. `const { g, tall } = night.page()`, then `window.ready = night.load('city', 'carriage', ...)` with the names of the pictures in `art/`.

## Colours

| Use | Colour |
|---|---|
| Night, the darkest ground | `#191627` |
| City and sky | `#23305a` |
| Walls and wood | `#5b4450` |
| Coat: the only red | `#913d36` |
| Lamp, brass, windows | `#eabc76`, the glow `#ffb645` |
| Skin | `#ead6b8` |
| Captions | `#fdfaf0` |

- Warm light needs a source in the picture: a lamp, a window, a pair of eyes. `night.glow([x, y], size, light)`.
- The side of a face nearest the lamp gets a thin bright edge; its strength is the second number in `air`.
- Grain and dark corners come from `night.finish(p)`, always last.

## Type

`Night Shift` (Archivo at weight 640, in `fonts/`), loaded by `motion.js`.

- A caption is a Part `{ lane: 'type', text, from, to, ...told(), color: '#fdfaf0' }`: 52 pixels high, in the middle, low; 60 pixels and higher up in 9:16. A line break in the text makes two lines.
- 1 to 6 words. A full stop, never an exclamation mark. One word alone is the strongest: "Good."
- No signs that explain. A mark on a switch or a badge is enough.

## The figure

`night.pose(part, look, act, t, { near: lamp.grip })` gives the pose, `night.person(pose, t, 'body')` draws it, then what is held, then `night.person(pose, t, 'front')` for the near arm. `night.stand(x)` gives the box: 3.8 heads tall, feet at y 824.

`look` is who they are: hat, coat, shade, trim, skin, hair, glove. Keep one table for each person, as `SOL` in `train.js`, and never change it between Scenes.

`act` is what they do, each a list of moments `[seconds, ...]`:

- `move`: sideways, up and down, lean in degrees (up to 29), how deep the knees go.
- `eyes`: where they look, -1 to 1 both ways, and the turn of the head.
- `far`: the free hand, counted from the feet.
- `mood`: `calm`, `worry`, `awe`, `focus`, `shock`. It changes at once.
- `blink`: the seconds. `air`: light on the edge, wind.

The lamp has its own list: sideways, up and down, turn, light. It swings late behind the body and goes nearly out before something happens.

## Layout

- Three planes at least: `night.plane(cam, 0.8, ...)` far, `1` where the people are, `1.18` a dark thing near the lens.
- Three sizes in turn: the whole place, a pair of hands or a lamp, a face. A cut always changes the size a lot.
- What is outside stands behind glass and is a shape with eyes, first a third of it, later more.
- 9:16: the figure and the thing they fear are never in one picture. Cut between them.

## Motion

- Every shot moves in slowly, a sixth nearer over its length: the camera Part has `see`, `zoom` and `go`.
- Order of a fright: eyes, 0.2 s later the head, then the lamp, then the body leans away.
- The world outside never stops: the city goes 64 units a second, the tunnel posts 225. Give `ride` the seconds before this Scene, so it goes on through a cut.
- A knock is a shake of 3 units for half a second, `knock: [seconds]`.

## Pace

20 s, 5 Scenes, 13 shots of 1 to 2.5 s. Then one long quiet shot, before the last sign.

1. The job and the place. The first sign, small.
2. It is clearer. They do the sensible thing.
3. It is nearer, and it does not tire.
4. They follow the rule. A breath out: we think it is over.
5. It comes from the side nobody watched. End on the face, no answer.

**When the user brings a recording of their voice** it leads: one caption for each sentence of `says` in `.kapecut/film/clips.json`, every cut in a pause, and at least 0.8 s with no word before the last sign. Leave the captions out then: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#fdfaf0", "ground": "#191627", "accent": "#eabc76" }`.

## Avoid

- Blood, wounds, a weapon, a scream, a face that jumps at the lens.
- Showing all of it. When it can be described, it is no longer frightening.
- A second warm colour without a source, or light on everything.
- A camera that stands still, or one that shakes without a blow.
- A figure that waves, bounces or smiles.

## The examples

One story: the conductor of the last car.

- `examples/scene-1.html`: the car at night, the lamp nearly goes out.
- `examples/scene-2.html`: somebody runs beside the window.
- `examples/scene-3.html`: closer, with a hand up.
- `examples/scene-4.html`: the shade comes down, a breath out.
- `examples/scene-5.html`: three knocks, from the other side.
