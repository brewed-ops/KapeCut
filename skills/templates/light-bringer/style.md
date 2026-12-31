# Light Bringer

A little one built of blocks: a white cube for a head, two dark eyes, dark square bars for limbs. It lives in a dark wood that shines in violet, and it carries a block of light. A small quest that ends with the world a bit brighter.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over places of blocks. It keeps the figure, the light, the beetle and the change from cold to warm; grass does not move and the view does not turn. Say so if the user asks for the clip exactly.

Before any code, name the thing that is carried, the place where it belongs, and what is different when it is there. The difference must be seen in the whole picture, not only at one spot.

**Only a few words from the user.** Take one thing and one place for it. The way there is short, the moment it fits is long.

A Scene loads `kc-parts.js`, `motion.js`, `blocks.js`, in this order, and ends with `window.ready = motion.ready(motion.load('forest', 'dark', 'lit', 'path'))`. Load only the places a Scene shows. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Night | `#121a2b`, `#1d2f45` |
| Shining caps | `#8a4fd0`, `#c79bff` |
| Wood, earth | `#5a3322`, `#3a2320` |
| Stone, moss | `#7a6d74`, `#4f5f2e` |
| Light, from its middle outwards | `#fffbe0`, `#ffd071`, `#f7a548` |
| Head: front, side | `#dad7dc`, `#c2c1cd` |
| Limbs, their edge | `#100b09`, `#3a281c` |
| Beetle | `#14424d`, `#1f5c66`, in the light `#2f7a80` |

Before the light is in its place all is blue and violet, and only the block is warm. After it, all is warm and the violet is far away.

## Type

- The sample has no words. If the film needs one, build it of squares of 12 px in `#ffd071`, one or two words, on dark stone.
- Spoken words are KapeCut's captions: `#fffbe0` on `#121a2b`, 48 px, at most 7 words, in the low sixth.

## Layout

- 1920x1080. `picture('forest', -x, -y, 2810)` and `picture('path', -x, -y, 2717)` go by, x up to 870 and 790. `picture('dark')` fills the page; `picture('lit', 343, 136, 1536)` lies exactly on it, seen after the camera went to 1.25.
- The figure is 600 px high, its head 240 px wide: a side to the left, the front with the eyes to the right.
- It stands left at x 730, the place for the light at x 1190, the beetle low on the right at x 1560.
- What shines is never at the edge.
- Only 16:9: the places are no taller. For another place ask the user for a picture in this hand: blocks, night, one warm spot, free ground.

## Motion

- `blocks.figure` is placed by the neck; the hands are places in the picture; `over` draws what it holds between its arms.
- `blocks.step(f)` gives the feet of a run, f 8.5 a second. It jumps once, 190 px high, 1 s long.
- The head speaks: it tilts 0.2 before a decision, 0.44 while it pushes. The eyes only shut, 0.12 s, or 0.3 s when it thinks.
- The light goes into its place slowly, 1.1 s, then nothing for a whole second.
- Then in this order: down the pillar 0.4 s, up into the lamp 0.25 s, the room gets warm 0.35 s, over the ground 0.4 s.
- The beetle moves only when the figure does not.

## Pace

15 s, 3 Scenes: 2.6 s of way, 9.6 s for the place, 2.7 s to run on.

A longer film puts more tasks between way and place, 5 s each, and keeps the change of light for the last one.

**When the user brings a recording of their voice** it leads: the run under the first sentence, the second without movement in its pause, the lamp on the word that solves it. In `project.json`: `"captions": { "color": "#fffbe0", "ground": "#121a2b", "accent": "#ffd071" }`.

## Avoid

- Figures, animals and blocks known from a game, and its letters.
- Round shapes on the figure.
- A second warm thing before the light is in its place.
- Thin limbs: they are 33 px, as they are dark on dark.
- White light: it is always yellow or orange.

## The examples

- `examples/scene-1.html`: the run through the wood, a jump.
- `examples/scene-2.html`: the light goes into the pillar, the room wakes up.
- `examples/scene-3.html`: on along the way of light.
