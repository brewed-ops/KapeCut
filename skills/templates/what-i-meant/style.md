# What I meant

The speaker is on a poster in the street. Friendly letters, a sunny ground: almost done! Then a strip is torn out over their eyes, and under it they look away. The rest comes off: not started. A new sheet is slapped over it with the next polite sentence, and gets torn too. At "I'm fine" the sheet gives way by itself, and with it comes down all that was ever said, one layer after the other, to the bare wall. There somebody says what they need. In the end the first poster hangs there again. The same strip is torn out, and under it is the same.

Before any code, find: **three things people say to be polite**, each of two or three words, and for each **what is meant**, as short, that everybody knows from themselves; the **big one**, that is said when nothing is fine; the **bare sentence** under it, which is the reason for the film; and what came of it, so that the **first sentence is true** at the end. Best is a pair where only one word changes: five minutes, five hours.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Polite sheets | mustard `#eab43e`, teal `#2f8279`, pink `#efaaa0`, cream `#f5ecd8`, blue `#3a539c`, each with a form in a second ink near it |
| What is meant | one black ink `#1f1a1c` on tomato `#e4573b`, kraft `#cfa770` or pink |
| The back of all paper and its torn rim | `#f4efe4` |
| The wall | plaster, with the rests of older posters |

A sheet never has the colour of the one under it: the tear has to be seen on a phone.

## Type

Both in `fonts/`, loaded by `motion.js`.

- `Polite` (Caprasimo), round and friendly, with the shadow of its second ink, for what is said.
- `Blunt` (Bowlby One), wide and black, without any extra, for what is meant and for the wall.

Small letters, two lines, 0.15 to 0.26. They are printed: they come and go with their sheet and do nothing by themselves.

## Layout

For 9:16.

| What | Where |
|---|---|
| The words | from 0.09 to 0.72 S, 0.075 to 0.5 S, on every sheet in the same place, so that a tear changes the word |
| The person | large, from under the words to the lower edge, the eyes at 1.04 S (the `speaker` Part) |
| Shreds of older sheets | at the edges, up to 0.22 S wide at the right and below |

The person stands at the same place on every sheet too. What a tear shows is the same head with another face.

## Motion

- **A rip** (`rips` of `motion.hang`): `shape` is what comes off, `way` the direction it is pulled in degrees, `takes` 0.32 to 0.5. The paper folds back on a line that runs over the shape, one sees its white back, rolled, and it is slow at first and then all at once. The print comes off with a little less than the paper: that is the white rim.
- **No two rips are the same**: a strip over the eyes; one word; down the middle to both sides; a sheet that gives way slowly (`start`) and then takes all others with it, 0.18 apart.
- **A slap** (`motion.slap`): a new sheet comes from the camera in 0.16, turned by 6 degrees, and is flat with a bang that shakes all by 0.02.
- **Bits** of paper fly at each rip and fall for a second.
- **Camera**: still, but for the hits, and 2 to 3 parts of 100 nearer before a rip.
- **Blur**: `motion.film` around every Scene. It is the paper that blurs; what is printed on it is drawn once for a Frame, so the face and the mouth never do.

## Pace

24 to 26 s: almost done 4.8, five minutes 4.3, no worries 4.5, I'm fine 6, so I asked 5.2. Each time: the polite sentence at once, then nobody says a word for a second, the rip, and what is meant in the same breath with it. The second of silence is the joke.

The hero moment is at two thirds: four layers in one second after the longest silence, then the bare wall, and nothing moves for 0.7 before it is said. Leave that alone, with no bits and no sound after it.

The end is the start: the same sheet, the same strip, the same speed. Only what is under it is new.

## Avoid

- A meaning that hurts somebody else. The speaker tells on themselves.
- More than three words on a line, or a third line.
- Rips for change only: each shows something.
- Paper that slides, fades or flips. It is torn or it is slapped on.
- Both faces the same. When the sheet changes, the face does.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 4.8, 9.1, 13.6 and 19.6. A take with pauses: give each Scene the second at which its first word is said, less 0.4 (0.1 in the first).
4. A slap ends 0.15 before its sentence is said. A rip is `from` 0.45 before what is meant is said, so the word is free when it is heard. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. The strips of the first and the last Scene lie from 0.86 to 1.18 S: bring the eyes there, or move the strip in `RIPS` to the eyes, the same in both.

**How to film it.** Upright, from the head to the belt, the face in the middle and no wider than a third of the picture, looking into the camera, an even light. Say the polite sentence with your best smile and stay so for a second, mouth shut. Then drop it: look away, a hand at the forehead, and say what is meant. The change of the face is all this Style needs. For the bare sentence no face at all, and quietly.

**With no cut-out** the video is a photo, torn out by hand and pasted on the poster under the words. On the sheet under it the same moment is printed in black dots on coloured paper. So one tears a photo and finds a cheap print, and at the bare wall only the photo hangs there. All of it works: only the ground of the poster is not seen behind the person.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then the person is cut out of paper with a white rim, before the rays and the sun of the poster, as large as the sheet, and on the wall they are pasted on the plaster itself. Film them so that the lower edge of the video cuts them, not the sides.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 5 screen pixels to one of the art, never smoothed or stretched. `pose` is `[[from, name], ...]`; the names are at the top of the file. `POSE` is what the polite sheet does and `MEANT` the one under it, at the same time. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `person` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 170 under the eyes. Give it two faces for each sentence, one for each sheet. Without a voice leave `SAY` empty.

## The paper

`paper/`, made by code for this film: `creases`, the folds that lie on every sheet, each time another way round, and `wall`. A sheet is `motion.print(name, { ground, form, ink, part, act, blunt, words })`; the forms are `rays`, `stripes`, `rounds` and `sun`. A new form is one function in `GROUNDS`. Each name is one sheet: two sheets that are seen at once need two names.

## The examples

- `examples/scene-1.html`: almost done! A strip over the eyes, then the rest: not started.
- `examples/scene-2.html`: five minutes, and one word is torn out of it.
- `examples/scene-3.html`: no worries splits down the middle.
- `examples/scene-4.html`: I'm fine. It gives way, and all layers come down to the wall.
- `examples/scene-5.html`: so I asked. The first poster again, and the same strip.
