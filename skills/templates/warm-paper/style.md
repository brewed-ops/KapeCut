# Warm paper

A small everyday story on warm paper: a figure with a round white head and two dots for eyes, a room with a door and a coat, a table with a cup on it. Thin ink lines, washed quiet colours. Little moves, and each move means something.

Before any code, find the one moment everybody knows: what does the figure want, what gets in the way, which small thing solves it? The film goes: the moment, the trouble, how long it takes, the one idea, the same moment again with the idea in it.

**Only a few words from the user.** Pick the most ordinary scene in which their subject turns up and let things show it: a letter that is lifted, a clock whose hands run, keys on a hook. Say nothing about the mind or the body that the user did not say. No numbers, prices or names of your own.

A Scene loads `kc-parts.js`, then `motion.js`. Copy an example and change its Parts: a Scene is only a list of Parts, `motion.draw` draws them in that order, so the place comes first.

## Places

`const { at, move, told, floor, table } = motion.page()`. All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. `at` takes one box for each format, in that order, `[x, y, width, height, size of letters]`. `floor` is where the wall ends: a figure or door ends there, y + height = `floor` + 4. `table` is the edge of a table.

- `draw: 'room'` with `floor`: wall and wooden floor. `draw: 'table'` with `floor: table`: a table under plain paper. `draw: 'paper'`: paper only, for a thought or a diagram.
- Another story needs another place, not this room with other things in it: a shop, a bus stop, a kitchen. Build it as a function in `KINDS` with `thing` (colour, wash, ink line) and `line`, 5 to 12 things, the wall plain where the figure stands.

## Colours

| Use | Colour |
|---|---|
| Paper | `#f4efe4` |
| Ink, titles | `#2b2622`, words in the label `#38382f` |
| Wall, strip, floor | `#e0cfb4`, `#e4d5bd`, `#6b4e34` |
| Table | `#d4c2a2` |
| Rust: what is wrong or loud | `#b86a50`, coat `#a9532f`, clock `#b97356` |
| Slate and sage: what helps | `#5f8c9c`, door `#586773`, tick `#5f7f5f` |
| Notes, letters | `#e8debb` |

All of them a little grey, never a pure colour. One rust thing in a shot. The uneven wash over a colour comes from `thing`: 0.3 to 0.6 on large things, 0.2 on paper.

## Type

- **Title**: `draw: 'title'`, `Warm Hand` (Neucha), capitals, 56 to 76 on the plane in 16:9, 104 to 116 in 9:16, 90 to 100 in 1:1. 1 to 3 words. Ink, or rust for the word that hurts.
- **Small words** by a thing: the same font, small letters, 42 to 52, in 9:16 84 to 110.
- **Label**: `draw: 'label'`, `...told()`, `Warm Label` (Poppins Bold) `#38382f` on a light plate, 39, in 9:16 62. 2 to 6 words, one row. It stands still and changes with a cut, where a speaker breathes.

The title is what the figure thinks, the label is what is told: never the same words. `Warm Hand` has Latin letters. For another script bring a thin handwriting font that has it.

## Layout

- 16:9: title at y 70 to 100, over the empty wall. The figure 300 high, the door at the right edge. Nothing under y 600 but the label.
- 9:16: title at y 330, label at 556, then the picture down to the foot: the figure 760 high on the floor at 1800, things two to three times as large as in 16:9. Words between y 341 and 1480, names under things in a diagram may stand lower.
- 1:1: title at 96, floor at 985, label at 1146.
- One figure, one thing that matters, one title. Half of the picture is quiet wall or paper.

## The figure

```js
{ id: 'figure', lane: 'layout', draw: 'figure', label: 'the figure', from: 0, ...at([360, 231, 150, 300], [240, 1044, 380, 760], [300, 510, 240, 480]),
  acts: [['rest', 0], ['think', 0.35], ['shrug', 1.7]], gaze: [[0, 0], [-1, 0.5], [0, 1.7]], moods: [['flat', 0], ['worried', 1.65]], holds: [['bag', 0]] }
```

Each list is `[what, second from the Part's from]`.

- `acts`: `rest`, `hold`, `think`, `shrug`, `hips`, `point`, `cheer`, or **the id of a Part**: the right hand goes to it. It reaches 0.4 of the figure's height from its shoulder: put the thing there, or it stops short.
- `gaze`: -1 left, 0 at us, 1 right. The eyes go first, 0.3 s before the hand.
- `moods`: `flat`, `happy`, `worried`, `startled`. Flat most of the time: the face is small on purpose.
- `holds`: `keys`, `phone`, `bag`. The thing on the wall ends (`to`) at the same second at which it is in the hand.
- `walks: [0.15, 1.35]` with `...move(there, here, 0.15, 1.35)`: it goes a short way. Once in a film.

## Things

`door`, `coat`, `hook`, `keys` (`swing`: when they were hung up), `clock` (`time: [[8.083, 0.2], [8.333, 1.5]]`: its hands run between two seconds, `wall: true` without feet), `mug` (steams), `letter`, `note` (with a strip of tape, words as Parts on it), `pen`, `arrow` (`ways`: start, bend, end), `line`, `tick`.

## Motion

- **The words lead**: a thing comes or moves at the word that names it, within 0.1 s. Not all in the first half second.
- Things that come: `ease: 'pop'` for a thing, `ease: 'calm'` for words, 0.35 s. What belongs to the place is there at the cut.
- An arrow draws itself in 0.4 to 0.5 s, a tick in 0.4 s, a thing is moved in 0.3 to 0.4 s, always `smooth`.
- The figure breathes, blinks each 3 s and looks. It does not wave and does not nod along.
- A hand touches what it moves. When no hand is in the picture, the thing moves alone and the hand is not drawn.
- The camera stands still. Another view is a cut.

## Pace

18 to 60 s, a shot 2.5 to 5 s, hard cuts. Something changes every 2 to 2.5 s in a shot. Go back and forth between room, table and paper: never three shots of one kind in a row. The last shot is the first place again, with the thing that changed.

**When the user brings a recording of their voice** it leads, at its own speed. Read its sentences in `says` of `.kapecut/film/clips.json`: one shot for one or two sentences, cuts in the pauses, each `from` at the second its word is said. Leave the label out in all Scenes: KapeCut puts the words on screen itself. In `project.json`: `"captions": { "color": "#38382f", "ground": "#f9f6ec", "accent": "#b86a50" }`.

Sounds, when they are wanted: `window.EVENTS` has a name and a time for each. Paper, a clock, keys on wood, quieter than the voice.

## Avoid

- Pure white, pure black, bright colours, gradients, a glow.
- A thick outline or one that shakes from Frame to Frame.
- A figure with hair, clothes, hands with fingers or a nose.
- One room for a whole film, or a figure that stands and talks.
- Words over the door, the coat or a face.
- Arms without a figure in a close view.

## The examples

One story: the keys that are never where they should be.

- `examples/scene-1.html`: the room. Ready, on time, a bag in the hand.
- `examples/scene-2.html`: the same room. It thinks, looks, shrugs.
- `examples/scene-3.html`: the table. A letter is lifted, a cup is moved.
- `examples/scene-4.html`: paper. The hands of a clock run.
- `examples/scene-5.html`: paper. A way in three steps: door, hook, tick.
- `examples/scene-6.html`: the room again. A short walk, the hand takes the keys.
