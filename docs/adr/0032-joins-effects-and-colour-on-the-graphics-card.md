# 0032 Joins, effects and colour are drawn by one painter, on the graphics card

**Why.** People put transitions, effects and colour on their film by hand, without an AI. A Scene is the AI's code, so none of that can be in it: it is entries in `project.json`, drawn over what the Scenes draw. What plays
must be what is exported, so there is one place that draws it.

**The way.** `sceneLayout.drawnAt(t)` says what a Frame is made of: one or two Scene pictures, what is done to each, the join between them, and the effects over all of it. `createMixer` (`viewer/joins.ts`) lets the Scenes draw
and hands their pictures to the painter, `skills/kapecut/mixer.mjs`, WebGL2. The Stage, Play (over pictures drawn ahead too, ADR 0025), the Export and `check-scenes.mjs` all use that file.
The order is always: a Strip's colour, its effects in their order, the join, the effects over the film.

- **A film without any of it costs nothing.** `drawnAt` is undefined there and the Scene shows by itself, as before. A cross fade, dip, push or wipe with nothing else on it stays on the plain canvas (`joins.mjs`): old films keep
  every pixel, and need no graphics card.
- **The same picture at any size.** Sizes are in Design pixels, so 720p, 4K and the small pictures of Play look alike.
- **The same picture on any card, as far as we can have it.** Chance (grain, dust, glitch) comes from whole-number arithmetic, never from `sin`, which each card rounds its own way, and from the Frame, never from a clock. Textures are read
  at a stated level, so the shaders have no gradients inside loops, which Windows' compiler refuses. Rounding in the last step may still differ by one of 255.
- **Motion blur is true.** What moves fast is drawn at 8 to 44 moments inside one Frame, over 0.6 of its time, and averaged. A wide blur is made on a small copy first, so it costs no more than a narrow one.
- **An effect's time is the Scene's** (seconds into it on a hold), so a Strip that is split shows what it did, Frame for Frame.

**Why the graphics card.** Measured on an Apple M5, hidden window, middle values, with the drawing of two simple Scenes in it:

| | 1080 x 1920 | 2160 x 3840 |
|---|---|---|
| two Scenes, nothing mixed | 3.1 ms | 10.7 ms |
| cross fade, plain canvas | 2.2 ms | 6.9 ms |
| whip, 32 copies on a plain canvas | 3.9 ms | 38.2 ms |
| one read of the picture's pixels from a plain canvas | 12.3 ms | 43.3 ms |
| whip, 32 moments, WebGL2 | 8.9 ms | 36.4 ms |
| WebGL2 to the Stage's canvas | 9.0 ms | 35.5 ms |

A plain canvas is quick at laying pictures over each other and cannot do more: a colour curve that leaves skin alone, a page that curls, torn paper or grain need sums for each pixel, and there that means reading them back, which alone
takes three quarters of a Frame at 1080p60. WebGL2 is in every Chromium, on Mac (Metal) and Windows (Direct3D). No library: it is one file of ours.

In the real window on that computer, a film of 58 Scenes with every join, effect and look (`scripts/demo-effects.mjs`, `npm run measure:play`): at 1080p and 30 a second no Scene is under 28; at 1080p and 60 one is, the page turn with 54; at 4K and 30
the effects and looks keep up but for the old film (27), and 13 of the 21 joins fall to 22 to 28, the plain push too, as two 4K Scenes draw at once. The painter alone takes 1 to 14 ms for a 1080p Frame. The Export has every Frame, however long one takes.

**No graphics card.** With hardware acceleration off a Mac has no WebGL at all, not even a slow one. The Stage then shows a cross fade instead of a newer join and the Scene without its effects, and says so. The Export refuses
before it asks where to save, as a film other than the one asked for is worse than none. Films without any of this are as before.

**The card goes away** (sleep, a driver that restarts). The painter throws `CardGone`, a new one is made and the same Frame is drawn again, up to five times with a longer wait each time. Without that an Export would hold a black Frame.
No card at all on such a try is one failed try too.

**The card is full.** WebGL draws nothing then and throws nothing. The painter asks for an error once per picture (0.1 to 0.9 ms, no difference in the time of a whole Frame at 1080p or 4K), and the Export stops and says to pick a smaller size.

**Many Scenes that use the card themselves.** Chromium keeps 16 of them per window and takes the oldest away without a word. An Export opens each Scene a second time, so KapeCut raises that to 64.

**Skin.** Looks and saturation find the colours skin has, dark and light, by hue from red to yellow and not by brightness, and change them less. Checked on portraits of people with dark and light skin.

**Flashes.** More than three a second can set off a seizure. No slider goes over 2.8. Together effects can, so the film's flashes are counted as a whole (`tooManyFlashes`), and the app and the check say where.

**A seam for what lies over the film.** `createPainter({ alpha: true })` draws one picture with clear edges and keeps what is see-through, so a clip or words over the film can have the same colour and effects.

**Known limits.** Not run on Windows yet. A Part cannot be picked on the Stage while an effect moves the picture. Little pictures of Scenes do not show effects.

Considered: `ctx.filter` (blur only, and 4K whip copies as slow as WebGL); WebGPU (not on every computer Chromium runs on, for nothing this needs); CSS over the page (the Export cannot see it); effects written into the Scene by the AI (needs an
AI, and is lost when it redraws).
