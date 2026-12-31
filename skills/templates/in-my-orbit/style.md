# In my orbit

Someone stands in an observatory at night, and what is on their mind circles their head like planets: it passes behind the head and in front of the chest. What they say runs round them on the ring of the telescope, and each phrase stops in front while it is said. First it all turns faster and faster, until a thing hits them on the head. Then they brake it and say one thing at a time: that one comes to the front, is done, and flies up to be a star. In the end the stars are a face.

Before any code, find: three to six **things you can hold** that stand for what is on the speaker's mind (a plant for "water it", never an icon of a drop), for each **one short command** and **what is done with it** in front, and the **one that matters**. That one is left alone in the dark, and it calls by itself. Last, find the thing that starts the circling again.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, heights marked `H` of the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The dome | `#0d2422` to `#2f5a4e`, old copper; darker at the edges |
| The ring | `#f6e8c9`, its rims brass `#d99a3c`; behind the head `#5a5240` |
| Words | `#1a1410` on the ring; not yet said, at 0.3 |
| Stars | `#fff3cf` |
| The one that matters | `#d8321f`, and nothing else of that red until it is in front |

The light is cold from above and warm from low lamps at both sides. When the one that matters is there, the warm light takes over.

## Type

`Orbit Wide` (Unbounded, weight 800) in `fonts/`, loaded by `motion.js`. All in small letters, no full stops, only on the ring.

- A sentence: 0.071 to 0.092. A command of two words: 0.112. The one word of the film: 0.19.
- A Part's box is the place in front where the words stop: 0.63 wide, from 0.09 to 0.72 S. As many words as fit there stop together. The ring grows to 1.62 of the size of its words, and without words it is 0.07 high.

## Layout

For 9:16.

| What | Where |
|---|---|
| Eyes | 0.445 H in the wide shot, 0.42 H in the near one |
| The ring in front | its middle at 1.06 S, under the chin |
| Things | an orbit of their own (`PATH` in `motion.js`), wider than the ring: in front they pass under the words, never over them |
| A thing in front | its middle at 0.715 H, 0.4 big |
| Stars | 0.066 to 0.148 H, over the head: two eyes, four for the smile |

Right of 0.72 S and under 0.65 H the phone apps put buttons and text: only things go there, no words.

## Motion

- **The ring** (`motion.ring`): a phrase comes from the right on a spring (230, 23) and is in front 0.05 before its first word; each word gets dark when it is said. In the last 0.2 of a Part the words run away to the left. The marks at its foot show that it turns.
- **The orbit** (`motion.turned`, `motion.things`): speeds in degrees a second. 52 at rest, 78 when it gets more, 330, 620 in the panic, 9 after the brake. A new speed takes 0.35 to 0.6 to reach. Behind the head a thing is 0.73 of its size and darker, in front 1.27.
- **Thrown in**: from outside the picture on a soft spring (60, 12), turning. Every new one knocks the others (`jolt`).
- **To the front**: spring (130, 17), round the side of the speaker. There something is done with it: watered and it stands up, tilted and sent off, lifted twice.
- **Done** (`up`): 0.42, `x ** 2.4`, to its place among the stars, with a flash. The camera gives 0.004 there.
- **The blow**: the thing leaves the orbit, goes wide round and comes down on the head. On that Frame the ring rocks by 16 degrees, all things jump, and the turning stops.
- **Camera**: 0.05 closer while it gets more, leaning by 5 degrees and 0.14 near in the panic, thrown back by the blow. It leans in by 0.07 to each thing in front, and 0.11 slowly towards the one that matters.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

24 to 26 s: this is my head 4.4, all at once 3.8, one by one 6.8, the one that matters 5.3, one at a time 5. The first eight seconds get faster and faster; the brake is a full stop within half a second. The commands get quicker towards the end, then comes a second with no word at all, and the phone rings into it. That call is the hero moment, at two thirds; nothing else moves there but the camera, slowly.

The last Scene lets the circling begin again: its last Frame, with one thing in the orbit, is the first of the film.

## Avoid

- Icons, emoji, logos or words that fly. Things, with weight.
- More than seven things, or two in front at once.
- A caption under it: the ring is the caption.
- Turning that never stops. The still orbit is what makes the fast one funny.
- Glow round anything but the stars and the lamps.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 4.4, 8.2, 15 and 20.3. A take with pauses: give each Scene the second at which its first word is said.
4. Put the words at the times they are said: `TIMES` has one number for each word of a line, in Scene time, and a line's Part starts 0.04 to 0.08 before its first word. Then the deeds: `FRONT` is when a thing comes and when it is done, 0.4 before its command is said and 0.3 after the last hand movement. `BONK`, `TAKE` and `RINGS` sit on a gesture or in a pause. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. The film covers the whole Frame and is cut at the sides; put the eyes at 0.4 H and the chin above 0.5 H: the ring runs under the chin.

**How to film it.** Upright, standing, from the head to the belt, two hands' width free above the hair for the stars, both shoulders in the picture. Plain clothes; the ground may be anything quiet, a dark one is best. The hands stay below the chest and come up five times: both to the head in the panic, one finger for "one", an open hand under the thing in front (hold it there while it is dealt with), a hand to the ear for the call, a hand over the eyes at the end. Look up after each thing that is done, to where its star will be. The still second before the call has to be in the take: wait, and only move the eyes.

**With no cut-out** nothing can go behind the speaker, so the orbit is made for that: it is 1.42 times as wide, only its front half is seen, and the ring and the things come in at one side of the picture and leave at the other. The person's own room stays, darker at the top so that the stars show. All else is the same: the words, the blow, the things in front, the stars.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then the person stands in the dome of this Style, and the ring and the things really go round: behind the head they are smaller and darker, in front they throw a shadow on the chest. Film with soft light from the front and a warm lamp at each side.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, 4 in the wide shot and 5 in the near one, never smoothed, stretched or turned. `pose` is `[[from, name], ...]`; the names are at the top of the file. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `scene` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, standing, drawn down to 270 under the eyes. It has the same poses on the same Frames: hands on the hips, both hands to the head, a blow, one finger, a hand to the ear, a hand over the eyes. Without a voice leave `SAY` empty.

## The place

`things/`, rendered in 3D for this film: `dome`, and seven things in 16 views each, side by side in one picture, from seen a little from the right to seen from the left. Another thing: a picture of your own on a clear ground, saved 16 times side by side as squares (the same picture 16 times is fine, it then turns less), its name added to `THINGS` in `motion.js`. Light it cold from above left and warm from below right.

## The examples

- `examples/scene-1.html`: three things circle the head, four more are thrown in.
- `examples/scene-2.html`: all of it turns faster, and the books find the head.
- `examples/scene-3.html`: the brake. The plant is watered, the letter sent, the dumbbell lifted; each becomes a star.
- `examples/scene-4.html`: two quick ones, a silence, and the phone rings.
- `examples/scene-5.html`: the stars are a face. Then the clock comes, and it begins again.
