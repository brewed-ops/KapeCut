# What If

A soft white figure alone on pure black, and what goes through its head: violet lines, a white bubble, letters, a stamp, a cage. Fear in pictures so simple that they need almost no words.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code. It keeps the figure, the colours, the order of the pictures and the timing; blur, the crowd and the broken bars are simpler. Say so if the user asks for the clip exactly.

Before any code, write the thought as the figure would say it, and three things it is afraid of. Each fear becomes one object that something red happens to.

**Only a few words from the user.** Take one "what if" people know, three answers the head gives at once, and one picture of how it lets go.

A Scene loads `kc-parts.js`, `motion.js`, `figure.js`, `things.js`, in this order. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Ground, always pure | `#000000` |
| Figure, bubble, words | `#ffffff` |
| Thoughts, rims, the lines between fields | `#8a78d8`, darker `#6455a8` |
| Fear: crosses, fist, cage | `#dc2c2a`, `#c3292b`, far away `#7a1618` |
| Crowd | `#f6f6f6`, `#a9a9a9`, `#8d8d8d`, `#5c5c5c` |
| The handle of the stamp, only there | `#6d3327` |

White is the person, violet the thinking, red what hurts. No red before the first fear.

## Type

- Only one line in a film, the thought itself: `What If` (Anton, in `fonts/`), capitals, 112 px in 16:9, 118 px in 9:16, white, above the head.
- It is a Part `{ lane: 'type', text, from, to, ...box(960, 330, 700, 120), size, color }`, drawn with `words(p.words, '400 $px "What If"')`.
- More words are captions: KapeCut's own, white, one line of at most 6 words, low in the picture.

## Layout

- The world is 1920x1080; 9:16 sees x 420 to 1500 and y -420 to 1500 of it. Give a Part other numbers for 9:16 as the last value of `box()`.
- One figure in the middle, 450 px high, with black all around it. Close in the bubble it is 340 px.
- Three fears stand side by side in slanted fields of 640 px, with a violet line of 13 px between them. In 9:16 they lie one above the other: 640, 480 and 740 px high.
- The cage is 1020 px wide and fits both shapes.

## Motion

- `person(x, y, size, pose, face, options)`: poses stand, point, accuse, despair, run, run2, down, crawl, stagger; faces angry, firm, hurt, cry, lost, calm. Go between poses with `keys(t, [seconds, pose], ...)` in 0.2 to 0.35 s.
- The tangle drifts all the time, 90 px a second. It gets thinner as the thought gets clear.
- A thought comes in from the side in 0.65 s and goes away by getting small in 0.4 s.
- Red is fast: a cross in 0.5 s, the stamp down in 0.2 s, up again in 0.35 s.
- The cage shuts in 0.7 s, stands still for 1.2 s, is drawn in for 0.45 s and breaks in 0.1 s.
- Pictures turn into each other: everything falls into one point and the figure stands where it was.

## Pace

10 s, 3 Scenes of 3.3 s.

1. The tangle, then one thought in it, and in the thought a fall.
2. Three fears at the same time, each with its red moment.
3. The question, the cage, the way out.

For a longer film give each fear a Scene of its own.

**When the user brings a recording of their voice** it leads: one picture for each sentence of `says` in `.kapecut/film/clips.json`, the red moment on the loudest word, the cage in the pause before the last sentence. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#000000", "accent": "#8a78d8" }`.

## Avoid

- Grey or blue grounds, a floor, a horizon, shadows.
- Clothes, hair, hands with fingers.
- Two fears that mean the same.
- An ending with a smile: getting out is enough.
- Real letterheads, signs or faces.

## The examples

- `examples/scene-1.html`: the tangle, the bubble, the floor that breaks.
- `examples/scene-2.html`: the crowd, the letter, the stamp.
- `examples/scene-3.html`: "What if?", the cage shuts, bends and breaks.
