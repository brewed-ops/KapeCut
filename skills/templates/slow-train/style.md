# Slow Train

A white figure with a round head, freckles and thin dark limbs, in a place painted in few quiet colours. Everything around it is calm and drawn with thin lines; what presses on it is red. For small feelings that everybody knows.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code. It keeps the figure, the place, the wipes and the change of light; brush spots and blur are simpler. Say so if the user asks for the clip exactly.

Before any code, name the place where people have this feeling: a station, a kitchen, a waiting room. Each part of a longer film has a place of its own; the figure and its phone, cup or bag stay the same.

**Only a few words from the user.** Take one feeling, the thing that causes it, and one small change that makes it quiet.

A Scene loads `kc-parts.js`, `motion.js`, `figure.js`, `station.js`, in this order. For another place write a file like `station.js` in the same hand: `hall`, `floor` and one thing that moves.

## Colours

| Use | Colour |
|---|---|
| Floor, near ground | `#8fb1ab` |
| Hall | `#6a8f8d`, `#567b7c` |
| The large thing (train) | `#478a8a`, `#5ba19e`, panes `#8fc4c0` |
| Pillars | `#363c60`, close to us `#121230` |
| Lines, limbs | `#1f2142` |
| Head, body | `#fdfefd`, hatching `#8fa3b8` |
| Too much | `#e24a43` |
| The good moment | `#e0cf9e` |

One family of green for the place, one dark blue for lines, red only as a thing in the air, warm yellow only at the end.

## Type

- The sample has no words. The figure's brows tell it.
- When words are needed use KapeCut's captions, `#fdfefd` on `#1f2142`, one line of at most 7 words, at 44 px or more, on the floor in the low fifth.
- No words on the train, the signs or the phone.

## Layout

- The world is 1920x1080. The figure is 730 px high, walks in the middle and has its feet at y 960. The platform begins at y 740.
- 9:16 sees x 440 to 1520 and y -520 to 1400: lamps and beams above, more floor below. The figure stays the same size.
- Near: the phone at the left, 720 px high, the face cut by the right edge, plain green behind them.
- Three depths at all times: the thing behind, the figure, something dark in front.

## Motion

- The look goes along with the figure: 330 px a second for the floor, 60 to 80 percent of it for the hall. `figure.walker(x, y, size, steps, mood)` with 1.8 steps a second; `mood` 0 is light, 1 heavy.
- The train goes the other way or faster, about 1000 px a second, and rolls out softly at the end.
- A black pillar passes in 0.4 s and hides every change of place or light. No plain cut between two wide pictures.
- Red alerts pop one after the other, 0.1 s apart, and beat about twice a second. Near they send out rings.
- A blink every 2 to 3 s, 0.14 s long. Tired eyes: the lids come down in 0.25 s and stay for half a second.

## Pace

10 s, 3 Scenes.

1. The place, the figure, all of it at once: 2.9 s.
2. Near: what it does to the face, and the thumb that lifts: 1.6 s.
3. The same way again, quieter; the pillar; the light: 5.5 s.

The last 2 s have no news. The figure just walks on.

**When the user brings a recording of their voice** it leads: a new place for each paragraph of `says` in `.kapecut/film/clips.json`, the pillar in the breath between them, red only while the sentence speaks of it. In `project.json`: `"captions": { "color": "#fdfefd", "ground": "#1f2142", "accent": "#e24a43" }`.

## Avoid

- Real stations, lines, phones or signs that can be read.
- Hair and clothes for the figure; other people who only fill the hall.
- A large smile at the end.
- Red in the place itself.
- A picture that stands completely still.

## The examples

- `examples/scene-1.html`: the platform, the train, the alerts.
- `examples/scene-2.html`: the phone and the face.
- `examples/scene-3.html`: quieter, the pillar, warm light behind the train.
