# Lost Letter

A figure of thin black limbs with a cream head, an olive cap and a red scarf, in a bright painted town over the sea. It feels like a page of a drawn novel that moves: clear light, big sky, one small adventure.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over painted places. It keeps the postman, the bicycle, the letter and the way the view moves; cloth and leaves hang still, and the houses do not turn. Say so if the user asks for the clip exactly.

Before any code, name the one thing that is carried, how it gets lost, and the moment it is back in the hand. The film is about that thing; the person follows it.

**Only a few words from the user.** Take one thing, one gust of wind, one catch. Nobody has to speak.

A Scene loads `kc-parts.js`, `motion.js`, `post.js`, in this order, and ends with `window.ready = motion.ready(motion.load('street', 'sea', 'town'))`. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Sky, sea | `#3b7fd0`, `#1f5ea8`, clouds `#fafbfc` |
| Walls in the sun, in the shade | `#e9d6a4`, `#a5967a` |
| Roofs | `#d97a48` |
| Shutters, trees | `#2f6749`, `#7fa23c` |
| Bicycle, its shade | `#34605c`, `#244643` |
| Scarf, cap, bag | `#e04a30`, `#76723c`, `#a35c32` |
| Letter, head | `#f7efd2`, `#f3e8cc` |
| Lines, limbs | `#2c241d`, `#1a1512` |

Blue and cream fill the picture. The scarf is the only strong red, so that the eye finds the figure at any size.

## Type

- The sample has no words. If the film needs one, it stands on the letter or a sign: `#2c241d`, one to three words.
- Spoken words are KapeCut's captions, in the low sixth: `#ffffff` with a dark edge `#1f3a5a`, 50 px, at most 7 words.

## Layout

- 1920x1080. `picture('street')` and `picture('town')` fill the page. `picture('sea', 0, -y)` is 1228 px high: a lower y shows more ground, 0 more sky.
- Each Scene has its own distance: the street with the figure small, the wheel so near that only half of it fits, the letter alone in the sky, the figure from the knees up.
- In the town the figure is on the left third, head at x 730, y 360, 180 px wide. The right side is free for what flies.
- The letter is 190 px long in the hand and 620 px when it has the sky for itself.
- Only 16:9: the painted places are no taller. For another place ask the user for a picture in this hand: midday light, thin lines, free ground for the wheels.

## Motion

- `post.ride` draws bicycle and postman; place it by the crank, the ground is 205 px below at size 1. `[0.5, 1]` as size makes the bicycle narrow, as if it came towards us.
- Wheels turn 9 rad a second, pedals 5. The scarf always blows backwards, two waves a second.
- From far to near in 1.8 s: size 0.27 to 0.8. In the second Scene the view rises 420 px while the bicycle leaves to the left.
- The letter never flies straight: it turns up to 1.3 rad, gets narrow (0.3) and wide (0.9) and slows down where the hand waits.
- The hand goes up 0.3 s before the letter is there. The eyes are on it all the time.

## Pace

6 s, 3 Scenes of 2 s, cut hard. Something passes close to us at the start of the first one.

A longer film repeats far, near, sky, catch with a new place each time, 2 to 4 s a Scene, and gives the last Scene one second more.

**When the user brings a recording of their voice** it leads: the street under the first sentence, the letter alone in the sky on the word that names what was lost, the catch in the pause after it. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#1f3a5a", "accent": "#e04a30" }`.

## Avoid

- Real towns, post offices and their signs.
- Rain, night, grey: this look lives from the sun.
- Two things that fly at once.
- Thick limbs: at size 1 they are 19 px, the lines round things 3 to 4 px.
- A figure in the middle with the same size in two Scenes one after another.

## The examples

- `examples/scene-1.html`: past the shutters, down the street towards us.
- `examples/scene-2.html`: over a stone, the bag opens, the letter is in the sky.
- `examples/scene-3.html`: above the town the hand gets it back.
