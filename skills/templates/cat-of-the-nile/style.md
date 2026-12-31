# Cat of the Nile

White heads, thin black arms, clothes of their time, and behind them a painted place full of sun. Short history: one custom, shown by the people who had it, without a lesson.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over painted places. It keeps the people, the cat, the light and the timing; cloth hangs still and hands turn less. Say so if the user asks for the clip exactly.

Before any code, name the year and the place, what people did there, and the thing they held in their hands while they did it. Check each fact; what is not sure is left out or said as unsure.

**Only a few words from the user.** Take the one custom that surprises, begin with the everyday moment before it, and end on the object.

A Scene loads `kc-parts.js`, `motion.js`, `people.js`, in this order, and ends with `window.ready = motion.ready(motion.load('room', 'temple'))`. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Walls in the sun, in the shade | `#e9c89c`, `#c98e5e`, `#8a5a45` |
| Painted bands, collar, ribbon | `#4fa9b2`, `#6f9a86`, `#c4694a` |
| Her top, belt | `#8f5226`, `#d6a43c` |
| Linen | `#efece6`, `#efe6d2`, shade `#cfc4ad` |
| Heads, hands | `#ffffff` |
| Lines, hair, arms | `#0b0b0c` |

The people have hard black lines, the places have none: that is what lifts them off. Turquoise is the one cool colour.

## Type

- The sample has no words. A date or a place, if the film needs it, is KapeCut's caption: `#ffffff` with a dark edge `#3a2417`, one line of at most 7 words, 52 px, in the low sixth.
- No signs and no writing that means something: the marks on the wall are only a pattern.

## Layout

- 1920x1080. `picture('room')` and `picture('temple')` fill the page. Both have free places for people where the examples have them; keep to these.
- The room: she kneels with her head at x 700, the cat stands at x 1240, light falls between them.
- The temple: one at x 480, one at x 1440, the stone between them at y 800. What the film is about lies on it.
- Heads are 180 to 230 px wide. Two people and one thing, never more.
- Only 16:9: the painted places are that wide and no taller. For another place ask the user for a picture in this hand: warm, soft, a free middle.

## Motion

- `people.kneeling`, `people.she`, `people.he` are placed by the neck; hands are counted from there. `people.cat` and `people.wrapped` stand on their lower edge.
- Calm: a hand strokes once a second, the tail swings 0.09 rad, a head tilts 0.05. The camera goes in to 1.24 in 3 s, then not at all.
- What is handed over goes slowly: 0.6 s to lay it down, 1.2 s before the hands let go.
- Faces change at once: smile, lips, open, oh, teeth; blinks of 0.13 s, a longer one of 0.3 s when it matters.

## Pace

10 s, 2 Scenes: 3 s of everyday life, 7 s for the custom. The last second is still.

For a longer film give each fact a pair like this.

**When the user brings a recording of their voice** it leads: the everyday moment under the first sentence, the hand-over on the sentence that surprises, the stillness after the last word. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#3a2417", "accent": "#4fa9b2" }`.

## Avoid

- Real rulers, gods with names, faces of known people.
- Jokes about what people believed.
- Costumes from another time in the same picture.
- Fast cuts, a shaking camera.
- Facts nobody has checked.

## The examples

- `examples/scene-1.html`: the woman and the cat in the painted room.
- `examples/scene-2.html`: the cat, wrapped, finds its place in the temple.
