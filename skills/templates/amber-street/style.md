# Amber Street

A black round head with cream eyes, a red hoodie, and behind it a street in the evening where the shops still have light. Small stories of a wish and a decision.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over painted streets. It keeps the figure, the light, the walk up to us and the run; turns of the head and folds in the cloth are simpler. Say so if the user asks for the clip exactly.

Before any code, say in one sentence what the figure wants and what it does about it. Both must be seen without words: the wish in the window, the answer in the legs.

**Only a few words from the user.** Take the wish, one number or word that stands in the way, and end with movement.

A Scene loads `kc-parts.js`, `motion.js`, `hood.js`, in this order, and ends with `window.ready = motion.ready(motion.load('street', 'run'), motion.letters('Poppins', 'poppins-bold.woff2', '700'))`. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Night, houses | `#2b1a2c`, `#432a3a`, `#5c3a44` |
| Sky, from top to bottom | `#3d5273`, `#7a4a5c` |
| Light of the shops | `#f2b65c`, `#ffdf8a` |
| Hoodie, its shade | `#dd4532`, `#b0352a`, inside `#8e2a24` |
| Light along one side | `#fbc98a` |
| Eyes, mouth | `#fbd6a0` |
| Head, hands, legs | `#08070a` |

Red belongs to the figure and to what it wants. Nothing else is red.

## Type

- Poppins, 700, `#17141a` on `#fffdf8`: on the phone 60 px, in the bubble 40 px, on the price card 38 px in `#4a2a2a`.
- Words are only on things: a phone, a bubble out of it, a card. At most 4 words at a time. Nothing hangs free in the air.

## Layout

- 1920x1080. `picture('street')` fills the page; `picture('run', -x, 0, 3792, 1080)` is a long street that goes by, x from 0 to 1870.
- Far away the figure is 660 px high and stands left at x 725. Near, its head is 390 px wide, touches the upper edge, and stands left of the middle at x 650 to 760. The right half shows what it wants.
- What it holds is beside its face, at x 1085, never over it.
- In the run it stays in the middle at x 975, feet at y 1010.
- Only 16:9: the painted streets are no taller. For another place ask the user for a picture in this hand: dark, one warm window, free pavement on the left.

## Motion

- `hood.stand` is placed by the neck, hands are counted from there. `sides` says where the elbows point: the near arm out to the left, the far arm down when it holds something up.
- It walks up to us in 1.1 s, while the street behind grows only by a tenth.
- `hood.run`: 2.7 steps a second, leaning 0.27 rad, the street 760 px a second. It starts slowly for 0.7 s.
- The face changes at once: smile, oh, small, sad, flat. The eyes look first, 0.3 s before the head or the hand goes there. One long blink before a decision.
- The light on the phone comes and goes within 0.1 s.

## Pace

8 s, 2 Scenes: 1.5 s to arrive, 1.5 s with the phone, 2 s for the sad face, 3 s for the run.

A longer film has one wish and more things in the way, 4 to 5 s each, the run only once and last.

**When the user brings a recording of their voice** it leads: the near view while it speaks, the phone on the number it names, the long blink in its pause, the run after the last word. In `project.json`: `"captions": { "color": "#fffdf8", "ground": "#2b1a2c", "accent": "#f2b65c" }`.

## Avoid

- Real shops, signs, makes of cars or phones.
- A second person with a hoodie.
- Light without a place it comes from.
- Black lines round the houses: only the near arm has one.
- Daylight.

## The examples

- `examples/scene-1.html`: the walk up to us, the phone, the sad face.
- `examples/scene-2.html`: the run past the shop and out to the open road.
