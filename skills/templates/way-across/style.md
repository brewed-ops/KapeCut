# Way Across

A thin figure with a red hat and a yellow shirt in a white room without walls. There is a gap in the floor. One line of light turns into a bridge. Bright, calm, sure of itself: the look for an idea that solves something.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code. It keeps the figure, the room, the light and the steps; cloth, hands and the soft light in the room are simpler. Say so if the user asks for the clip exactly.

Before any code, name three things: what lies on the other side, what the gap is, and what builds the way over it. If the way is not something the user has made, ask once what it is.

**Only a few words from the user.** The gap is the problem, the one who runs past is the usual try, the line of light is the user's idea.

A Scene loads `kc-parts.js`, `motion.js`, `figure.js`, `place.js`, in this order. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Room, light | `#ffffff` to `#dfe4e8` |
| Blocks, their sides | `#eaeef1`, `#cdd2da`, `#b2bac4` |
| Hat | `#d92f2c` |
| Shirt | `#f6d03c` |
| The idea: pen, light, glass | `#7fd6ee`, `#a6dfee`, `#35b9d8` |
| Done | `#45b649` |
| Lines | `#0c0c0e`, 5 to 10 px |

Red and yellow belong to the figure. Blue is the idea and nothing else, green comes only at the end.

## Type

- The sample has no words, and the pictures carry it without.
- When words are needed use KapeCut's captions in `#0c0c0e` on the white room, one line of at most 6 words, at 48 px or more, in the low fifth.
- Never on the glass, never on the blocks.

## Layout

- The world is 1920x1080, the floor under the figure at y 818, its far edge at y 664. The figure is 600 px high and stands at a third.
- The gap is always in the middle: from x 834 to 1162 at the far edge.
- 9:16 sees 1080 px of the same world: the camera Part has its own `narrow: { see, go }` and goes along with the figure. More room with blocks above it, more depth below.
- One figure, one small one, one thing of light. The rest stays white.

## Motion

- `figure.boy(x, y, size, pose)`: hands counted from the floor point, `feet`, `lean`, `look`, `blink`, `kind` (fist, loose, grip), `hold` for the pen. `figure.stride(steps)` gives a walk; 3 steps a second is a run, 2 a walk.
- In the run the floor comes towards him, he stays at a third: `place.floor(shift)` from 376 to 0 in 2.3 s, slow at the end.
- The light is drawn in 0.7 s, held for 0.6 s, closed in 0.4 s. The panes come one after the other in 0.45 s.
- Each step on a pane gives a tick: up in 0.25 s, gone after 0.9 s, its ring on the glass after 1.9 s.
- A blink before each decision. White dust when somebody runs or falls.

## Pace

10 s, 3 Scenes.

1. The way there, the gap, somebody who falls into it: 3.7 s.
2. The idea: 2.7 s.
3. Over, step by step: 3.6 s.

Longer films make the four panes four steps, each with a Scene of its own.

**When the user brings a recording of their voice** it leads: the light is drawn on the sentence that names the idea, one pane for each point, the tick on its last word. In `project.json`: `"captions": { "color": "#0c0c0e", "ground": "#f3f5f7", "accent": "#35b9d8" }`.

## Avoid

- Grey weather, dark corners, a second colour in the room.
- A bridge that is there from the start.
- A bad fall: the small one is a line, and a puff of dust.
- Words or logos on the shirt.
- Ticks for things that are not done.

## The examples

- `examples/scene-1.html`: the run, the gap, the small one.
- `examples/scene-2.html`: the pen and the line of light.
- `examples/scene-3.html`: four panes, four ticks, the other side.
