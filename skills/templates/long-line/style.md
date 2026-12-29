# Long line

One line, from the first Frame to the last. It is drawn day by day, falls through the floor of its chart, hangs in the rain beside the speaker, is taken by the hand and pulled out: a month, a year, ten years. The numbers never change, only how much of them is seen. The day that looked like the end is a dent.

Before any code: find the row of numbers and its worst day. The day has to be real pain at the near scale (down to nothing) and hardly there at the far one. If it still looks bad after ten years, this is not the Template for it. Numbers that are made up have to look made up, as cups of coffee do; a real claim needs its source.

**Only a few words from the user.** Then the line is a story, not a claim. Take the one thing their days are full of (loaves, songs, seedlings, stitches), a bad day anybody can picture, and let it climb again. No money, no date, no growth, and no number that could be read as a fact about them: the labels say `good day`, `rain`, `today`, not how many, and the tags with numbers in the examples become words or go. `My First` and its unit stay, as every beginning has a first month and a first year, or become another two lines of the same kind. The first label, or the title, names the thing itself (`first run`, `first loaf`), so one knows in the first two seconds what the line counts. Friends may come and pull with it, one more at each pull.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The board | `#08080a` |
| The line | edge `#8f0512`, body `#ff1f2d`, its middle half way to white; the light it throws is the same red |
| Under the line | `#ff1f2d` at the top to a third of it at the axis, only after the last pull |
| Words, axes, dots | `#ffffff` |
| The plan | `#8a8d93`, dashed |
| Labels | `#f7f5ef` with `#101114` words |
| Time gone by | `#f4e409`, the bar under the axis and nothing else |

The street has its own two lights: a dark blue sky with orange lamps in the rain, low yellow sun after it. The weather follows the line. Dark at the fall, sun by the third pull.

## Type

Two faces, both in `fonts/`: `Line Sans` (Funnel Display, 700 and 800, tracking -0.028) and `Line Serif` (Newsreader Italic, 1.1 times as large, tracking -0.03).

- The title is two lines: `My First` 0.108, and the unit of time 0.215 in the serif. Only that word ever changes. Write it `*so*` in the text of a Part.
- Labels 0.05, one number and one word.
- The caption 0.062, one to three words at a time, the ones being said.
- The last words: 0.155 and, in the serif, 0.4, on the sky and behind the head.

## Layout

From the top, for 9:16:

| What | From the top | Size |
|---|---|---|
| `My First` | 0.085 | 0.6 wide |
| The unit | 0.225 | 0.82 wide |
| The chart | 0.46 to 0.85 | 0.77 wide, 0.13 from the left |
| The time bar | 0.876 | 0.013 high |
| The board ends | 0.97 | |
| The eyes | 1.33 | the hair stands in front of the board |
| The caption | 1.535 | on the chest |

## Motion

- **The plan**: a dashed line in `#8a8d93`, straight up to what was hoped for (`PLAN` in `motion.js`), there from the first Frame. The real line passes it before it falls, and the plan goes out as the line breaks the floor.
- **The line runs, waits, runs again.** `day(u)` says which day it has come to. Slow for the first two cups, then faster. The camera stays close to its end and only then sees it all.
- **The fall**: the top holds for 0.95 while the speaker says the day. Then 41 to 0 in 0.34, speeding up (`x ** 1.7`), and no stop at the axis: the end goes on through the floor, down into the street, and swings there on its cord. The picture jumps 0.016.
- **The grab**: the hand closes on the Frame. The cord is tight at once and shakes (46 a second, dying off at 6).
- **Three pulls**: the first one gives nothing, 0.95 later the second makes a year of it, 2.1 later the third makes ten. Each is a spring (46, 9.4) and the arm goes down with it, 0.05, 0.09, 0.12. The hand holds the end the whole time.
- **Let go**: the cord flies back up in 0.3 and the speaker falls backwards.
- **Into the dent**: 1.05 long, 26 times closer, each moment by the same share. The line stays fine on the way in. The cut lies on the white dot at the bottom of the dent: same place, same size, the line now lies across the street.
- **The unit** turns like a drum, spring (210, 20).
- **Blur**: `motion.film` around every Scene. The speaker's pose, the caption and the running numbers change between two Frames and never blur.

## Pace

25.4 s: up 5.2, the fall 4.4, almost quitting 2.7, the pulls 8.2, the dent 4.9. After the fall nobody speaks for 1.0, there is only rain. The hero moment is the third pull, at 15.9, just under two thirds. The last sentence comes after a second of quiet and one touch of the line.

## Avoid

- A second line of numbers, a legend, a grid, a percentage. One row of numbers.
- Changing the numbers between the scales. `DATA` in `motion.js` is one list, and all three views read it.
- Red anywhere else, and light around words.
- Leaving the line alone: in every Scene somebody looks at it, points at it or holds it.
- Sun before the pull. The weather is earned.

## The numbers

`DATA` in `motion.js`: `[day, how many]`, in order, with `DOWN` as the day of the fall. `far(k)` in the Scenes says how wide and high the chart is at 0 (a month), 1 (a year) and 2 (ten years): change its days and its highest number with yours, and the labels in the Parts with the numbers on those days.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins: 0, 5.2, 9.6, 12.3 and 20.5 for one take.
4. Put the words in `SAY` at the times they are said, `[from, to, words, 1 when stressed]` in Scene time, and the actions (`TOP`, `GRAB`, `TRY`, `ONE`, `TWO`, `PLUCK`) on the gestures.
5. The video fills the picture under the board, and all of it in the two Scenes without a board. `shiftX`, `shiftY` (pixels) and `zoom` in the `speaker` Part move and size it.

The face goes in the middle of the space under the board, at 1.33, with 0.2 free on the right for the cord. Keep the upper third of the video plain in the last Scene: the two words stand there. Film it outside, or beside a window, and hold an empty fist up at the right at the grab. Then set `HAND` to where the fist is: in the Scenes `hand` is the spot the cord ends in, so give it the fist's place in the picture instead.

Nothing cuts a person out of a video here, so the hair does not stand in front of the board, and `dent.` in `scene-5.html` would lie behind the whole video. Move the two `motion.title` calls from `between` to `front` there and keep them above the hair. The light of the street does not fall on a video: `place/` is not drawn, and the rain only when `wet` is more than 0. Set it to 0 if the video is dry. The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, never smoothed, stretched or turned. It moves by changing its pose on the Frame of a word or a pull. `pose` is `[[from, name], ...]`; the names are at the top of the file. The sky, the lamps and the line itself fall on it: `daylight` in `motion.js` holds where each stands and its colour, so change them with the place. KAPE belongs to BrewedOps and is not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** This is the usual case. Nobody talks to the camera, and KAPE stays out. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.speaker(null)`:

```js
motion.yours({ figure })
```

`figure` draws the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who had the bad day: it looks up at the line, takes hold of its end and pulls. The middle between its eyes is at 0, 0, the top of its head at -112, its soles at 270, its body 95 to each side. Draw it in plain colours in full light, round and simple, with dark outlines of one width: `motion.js` puts it in its place at its size and lays the light of the place on it, so draw no shadow and no light yourself. Draw all of it: head, body, two arms with hands, legs. `pose` is the name the Scene gives for each moment: keep the names and times of the examples, and give each at least another arm, mouth and brow. In `pull` one arm is up and its fist is at 95, -50, where the line ends; in `knocked-back` it leans back with both arms out. The hair, skin, clothes and colours are the same in every Scene.

Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it.

## The place

`place/rain.webp` and `place/sun.webp` (864 x 1536) are the same 3D street with a coffee cart, out of focus, at two times of the day. `sun` in `motion.scene` goes from one to the other. For another place, make the same view twice, dark and light, with a plain sky in the upper third.

## The examples

- `examples/scene-1.html`: the first month, day by day, to 41 cups.
- `examples/scene-2.html`: day 23, the line goes through the floor and it rains.
- `examples/scene-3.html`: close to the speaker, who nearly quits, then takes the line.
- `examples/scene-4.html`: three pulls, a year, ten years, and the way into the dent.
- `examples/scene-5.html`: the dent in the sun, a touch of the line, the last sentence.
