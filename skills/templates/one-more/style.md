# Just one more

One person, one evening, one small habit. A soft white figure without a face sits in a warm drawn room, does the same little thing again and again, and something they care about is lost a bit each time. The words are very few and each has one coloured part. At the end the figure does the other thing, and one sentence says what it was about.

Before any code, write the story in five beats: the excuse, what is at stake, twice or three times "again" with a larger price each time, the moment they notice, the other choice with its last sentence. If the price cannot be SEEN getting larger (steam gone, a clock on, a warm number turning cold), choose another price.

**Only a few words from the user.** The habit, what it takes away, the last sentence. The story is told without a voice: action, short words and sound do it.

A Scene loads `kc-parts.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order.

## Places

`const { at, go, near } = motion.page()`. All places are on a stage: 960 by 540 in 16:9, 540 by 960 in 9:16, 640 by 640 in 1:1. `...at([327, 191.5, 394, 350], [140, 530, 375, 333], [75, 255, 450, 400])` has a box for each format, x, y, width, height; words have their size as a fifth number. Things keep their shape: only the width of their box counts, the height follows.

`near(1.1, 475, 355)` is what one sees when the room is 1.1 times as large around that place. The Part `view` takes it, `go([[2.8, all], [3.45, close]])` moves it.

## Colours

| Use | Colour |
|---|---|
| Wall, light and stripe | `#ead4a7`, `#d5b579` |
| Wood: panel, floor, table | `#b89564`, `#a87b50`, `#cda36a` |
| The figure | `#f7f7f4`, with a soft warm light around it |
| Lines | `#574735`, 0.7 to 1.5 wide |
| Curtains, chair, plant | `#a56452`, `#78836a`, `#344b36` |
| Words | `#f7f7f4`, one part in `#f2c35e` gold, `#ef8267` red for the loss, `#91d5b4` green for the choice |
| What has gone cold | `#8cb9d1` |

The room is warm and a little faded, the figure is the lightest thing in it. Gold is the usual accent. Red once, green once.

## Type

`Life Words` (Poppins Bold, in `fonts/`), loaded by `motion.js`.

- **The words**: `draw: 'told'`, size 30 on the stage in 16:9, 42 in 9:16, 36 in 1:1. 2 to 5 words, one or two rows cut by meaning, in the middle above the figure. The part between stars has the accent: `'Now dinner is *cold.*'`. A small dark edge and a soft glow are in `motion.js`.
- **The facts**: `draw: 'facts'`, size 23, a dark plate with the time and one number. Only while something is being lost; it goes before the last sentence.

In the user's language. For another script bring a bold round font that has it.

## Layout

- 16:9: the figure a little left of the middle with its table, window at the right, picture, clock and plant at the left. Words at y 54, facts at y 102.
- 9:16: laid out for itself, room high above the figure. Words at y 165, facts at y 242: never higher, an app covers what is above y 144. The figure between y 530 and 860, at the lower end floor, not nothing.
- 1:1: the figure large, words at y 62, facts at y 108.
- The figure and what it can lose are always in the same picture, near each other.
- Every thing in the room stands on something: floor, table, sideboard, wall.

## What a Part can be

| `draw` | What | More |
|---|---|---|
| `room` | striped wall, wood panel, floor | first in the list |
| `window`, `picture`, `plant`, `sideboard`, `lamp` | things of the room | |
| `clock` | a clock that goes on with each swipe | `swipes`, `hour` |
| `shade` | the light: darker sides and floor | after the things of the room |
| `dinner` | the figure on its chair, table, phone, bowl | `swipes`, `glance`, `notice`, `down` |
| `told`, `facts` | words | `beats`: seconds at which they jump a little |
| `top` | a dark band behind the words, in 9:16 | |
| `view` | what one sees of the room | words do not move with it |

**`swipes`** is the clock of the story, and `dinner`, `clock` and `facts` share it: `[[0.3, 0.82, 5, 58], [2.05, 2.63, 20, 38]]` is from, to, how many minutes have gone by, how many degrees are left. All that happened in Scenes before is in the list too, with seconds before 0. So each Scene knows where the story is, and a cut inside it is not seen.

**`glance`**: the second at which the figure looks at the bowl. **`notice`**: it touches the bowl. **`down`**: it puts the phone on the table, 0.64 s, and takes the bowl in both hands, 2.7 s in all.

Another story needs its own action. In `motion.js` the figure is a set of joints: hip, shoulder, head, hands and feet on a plane where the seat is at y 708. Write a function like `putDown` that gives those joints for a time, keep hip and feet where they stand, and let `joint` find elbows (bones of 52 and 58). A hand is always ON the thing it holds: take its place from the thing, not the other way round. New things are drawn with `painter`: flat colour, thin brown line, one lighter line where light falls.

## Motion

- The figure does one thing at a time, and it goes off quickly and stops firmly: a swipe 0.45 to 0.6 s, a hand to the table 0.3 s.
- Between two actions it is nearly still: it breathes, no more. With each swipe it leans 1 to 4 degrees further in.
- Contact first, then movement: the hand is on the bowl for 0.18 s before the bowl goes up.
- With each swipe three things happen at once: the screen goes on, the clock goes on, the warmth goes down. Two small strokes beside the phone mark it.
- The words come in 0.08 s, 2 percent too large, and settle in 0.11 s. They leave in 0.065 s. The last ones fade in 0.5 s.
- What one sees comes nearer once, when it gets serious: 1.1 times in 16:9, 1.38 in 9:16, in 0.65 s. It goes back when the phone is away.
- No flash, no shaking, no other camera.

## Pace

14 to 18 s. The first words are there in the first Frame, with the habit already going on. Then: 2 s excuse, 1.8 s what is at stake, 1.75 to 2.4 s for each "again", 1.8 s the loss, 3 s the choice, 3.2 s the last sentence. The room does not change; Scenes are cut where the words change, and the picture goes on through the cut.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: each swipe is on the word that names it. Leave `told` out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#f7f7f4", "ground": "#111d26", "accent": "#f2c35e" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. A soft swipe, phone on wood, a bowl, a quiet room under it.

## Avoid

- A face, hair or clothes on the figure. What it feels is in its back and its hands.
- A lecture. No "studies show", no list of tips.
- Words that say what one sees: "They scroll again".
- More than one number on the plate that changes for its own sake.
- Black at the end. The room stays to the last Frame.
- Screens with real apps or logos on them.
- A second room, a second person or a dream picture, unless the story cannot do without.

## The examples

One dinner, from hot to cold.

- `examples/scene-1.html`: the excuse and what is at stake. The first swipe, a look at the bowl, the room comes nearer.
- `examples/scene-2.html`: twice again: the clock goes on, the steam goes.
- `examples/scene-3.html`: it is cold. The figure touches the bowl.
- `examples/scene-4.html`: the phone goes face down on the table, the bowl is taken in both hands.
- `examples/scene-5.html`: the last sentence, with the bowl in both hands.
