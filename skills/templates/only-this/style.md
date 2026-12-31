# Only this

Somebody sits at a desk that is full to its edge and says: I did ten things a day. Now I do three. One cup. The room gets soft, pale paper spreads from the cup, and then there is only the cup, in morning light, with its steam. One page. One hour, that runs. Then the paper goes on and there is nothing on it, and nobody says a word. Out of that the room comes back, and the desk is empty but for the three.

It is the quiet one. Nothing hits, nothing shakes, and every move takes longer than a second.

Before any code, find: **three things**, each one word and each something that can be **held** (a cup, a page, an hour in a glass; not "focus"), and what the **many** things were that they take the place of. The three have to stand on the desk from the first Frame, between all the rest. If the film needs a fourth, it is another film.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The paper | `#e9e4d8`, with its grain and two panes of the window's light |
| The pill | `#fffdf7` |
| Words | `#bcb4a5` until they are said, `#26241f` from then on |
| The room | olive wall, oak, morning from the left |
| The three things | their own, one of them warm: the cup `#b5401c` |

On the paper there is one thing and its shadow. No line, no second colour.

## Type

`Calm` (Hanken Grotesk, 600), loaded by `motion.js` from `fonts/`. Small: 0.07 for a sentence, 0.085 for the name of a thing. One line of up to six words in a pale pill, small letters, no full stops. This Style does not shout; that is why it is read.

## Layout

For 9:16.

| What | Where |
|---|---|
| The pill | from 0.08 to 0.74 S, at 0.17 S, always there |
| The speaker, head and chest | the `speaker` Part, in the middle, the eyes at 0.4 of the height |
| The desk | from 0.7 of the height down |
| The thing on the paper | its middle at 0.5 of the width and 0.55 of the height, 0.38 to 0.72 S wide |

## Motion

- **A word is said** (`motion.pill`): it darkens in 0.18. The pill comes in 0.35 and goes in 0.3.
- **All goes but one** (`motion.spread`): the room gets soft, and paper spreads from the thing itself over 1.2. The thing does not move until the paper has reached the edges; then it glides to the middle in 1.6 and gets larger. That it stood there all the time is the point.
- **Along the paper** (`x` of `motion.thing`): the next thing is one Frame further on the same sheet. 1.3 for each, slow at both ends.
- **Life**: steam over the cup, sand in the glass, the light on the paper. That is all that moves while a thing is looked at.
- **Back** (`spread` with `back`): the room comes through the paper from the middle, over 1.7.
- **Camera**: it goes nearer by 3 parts of 100 in a whole Scene. No hits.

## Pace

26 to 27 s: ten things 5, one cup 4.6, one page and one hour 5.8, nothing 6.4, the rest can wait 5. After each name at least 1.4 in which nothing is said.

The hero moment is the empty paper, at two thirds: 1.3 with nothing in the picture at all. It will feel too long in the editor. Leave it.

The end is the start: the same desk, and one more thing is thrown on it. This time it is forgotten in a second.

## Avoid

- Two things on the paper.
- A thing that comes from outside. It has to have been on the desk.
- Music with a beat, sounds for the pill.
- Filling the nothing.
- Bigger words. If a word needs to be large, take another Style.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 5, 9.6, 15.4 and 21.8. In the third nobody is seen, so there only the voice has to fit.
4. The times in the second list of `motion.pill` are when each word is said. The paper starts 0.2 after the name is out: `PAPER`. When a Scene gets longer, change `TOTAL` with it, and give the time to the silence.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. Put the eyes at 0.4 of the height, and leave the lowest quarter of the video free: the desk stands before it.

**How to film it.** Upright, sitting at a table, from the head to the table, the light from a window at your right (the left of the picture). Speak quietly and slowly, as to one person at the same table. After each name wait two seconds and do not move. For the way back, sit with your eyes shut and open them. At the end look at the thing that lands before you, and let it be.

**With no cut-out** the person keeps their own room, and the desk with the things stands before it. The paper takes over the whole picture either way, so nothing of the idea is missing. A room with a calm wall fits best.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then they sit in this room, with its window and its shelf, and light, desk and person are of one piece. The cut-out ends below the edge of the desk, so film to there.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 4 screen pixels to one of the art, never smoothed or stretched. `pose` is `[[from, name], ...]`; the names are at the top of the file. Two or three poses in a Scene are enough here. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `room` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 170 under the eyes. Or leave the chair empty: the desk and the paper tell this film alone. Without a voice leave `SAY` empty.

## The things

`room/`, rendered in 3D for this film: `room`, the empty `desk`, the `full` one, and each thing by itself on a clear ground, seen from the same place, so that it fits on the desk and on the paper. `THINGS` in `motion.js` says where each stands. Another thing: a picture on a clear ground, the light from the upper left, seen from a little above, 700 pixels wide or more; put its place, width and foot in `THINGS`. It gets its shadows from `motion.thing`. Steam and sand are for the cup and the glass only.

## The examples

- `examples/scene-1.html`: a full desk. I did ten things a day, now I do three.
- `examples/scene-2.html`: one cup. The room goes, and it stays.
- `examples/scene-3.html`: along the paper: one page, one hour.
- `examples/scene-4.html`: then nothing. Out of it comes the room, tidy.
- `examples/scene-5.html`: the rest can wait, and one more thing lands on the desk.
