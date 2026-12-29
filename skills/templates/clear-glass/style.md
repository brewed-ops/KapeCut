# Clear glass

A screen full of things that call, and somebody in it who is not seen: solid clear glass, known only by how the things behind it bend. Where it has been, it is quiet. When all is in order, light comes on inside it, and there it is. Then it goes back to its corner, clear again.

Before any code, write one sentence: what is loud, what the clear one does to it, and what we see when the light comes on. The glass is the actor. If it could be cut out, start again.

**Only a few words from the user.** Then the clear one is what they make or do, and the noise is what calls all day somebody who needs it: ten sheets with a sender and three words, as people write, in the user's language. The senders are roles (`Boss`, `Mama`, `Group chat`), not persons, and no real app is named. The list is six of those calls and what becomes of each: `later`, `no`, `after coffee`. The name is the one they gave.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Night: the ground of the loud half | `#020308` |
| Its bands of light, from the dark out | `#16264c`, `#e08a06`, `#8fc0d6` |
| Day: one Scene only | `#fbfbfd`, bands `#5fe6e6` and `#dcb0f6` from above |
| The light when it is seen | `#8a78e6` on the ground, `#f07be8` in it, its edge cyan |
| Words | `#f6f7fb` on night, `#0c0d12` on day |
| The one mark | `#ef2b22`: its band, and the dots that count what is not read |

The bands are light on a wall and not a gradient under a page: at least half of the night stays black, they move all the time, slowly, and they never lie behind small words. No gradient in a word.

## Type

`Glass Sans` (Instrument Sans, in `fonts/`), loaded by `motion.js`.

- A line: weight 600, 0.10 to 0.14, tracking -0.035, one line of at most 5 words, one to a Scene.
- The name: weight 700, 0.5.
- Under the name: weight 500, 0.064, `#c9cde0`.
- On sheets: weight 600 at 0.036 to 0.045, the second line weight 450 at 72%.

## Layout

- The line stands in the middle, or left with the sheets at the right. The glass crosses it at the height of the letters, never above or under them: without something behind it, it is not there.
- Sheets stay out of the line's row. Near ones are larger, far ones smaller and softer: 0.6 to 1.2 in size.
- The glass is 0.44 to 0.56 high while it works, 0.24 in its corner. It covers a word only while it goes by.
- Turn the board and not the sheets: `cam: { rx, ry }`, up to 0.42, and back to flat when all is in order.

## Motion

- **The glass**: it glides as in water: 1.7 to 2.4 for the whole width, leaning up to 0.22 into the way, a small sway (2 to 3 rad/s) at all times.
- **Words**: one after the other, 0.11 to 0.17 apart, each out of a blur from the left in 0.42. `motion.say`.
- **Clear behind it**: a line is blurred until the glass has gone over it. `sharp` of `motion.say` takes the place of each letter.
- **Sheets that come**: from in front of the lens to their place, 2.7 to 1 in size, spring 13, closer and closer in time.
- **Sheets that are put right**: each turns level as the glass goes by, spring 15; its mark fills, its answer comes from the right.
- **The light**: from the hem up in 1.25, a bright line on top of it. The sheets give one after the other, 0.07 apart.
- **Eyes**: shut until all is still, then open (spring 20), left, right, at us, and then the smile.
- **Blur**: `motion.film` around every Scene; a fast moment is drawn 3 to 12 times, the lens is open for 0.02.

## Pace

23 to 26 s, five Scenes. The first Scene goes from one sheet to ten in 1.4, then all of it is slowed by the glass. The order is made in even steps of 0.36. The light comes at about two thirds of the way in, after 0.7 of almost nothing; the eyes open 0.35 after it is full. The end has 1.2 without a move but the light going out.

Every cut goes through the glass: it comes at the lens and the next Scene is what is seen in it, day in the shape of the clear one, which opens over about 0.5 s and across the cut (`motion.dawn`), so that dark never turns to white in a Frame; it sinks out at the bottom and comes in at the top; it stays in its place while the list closes round it; the sheets open and it goes on.

## Avoid

- The glass in front of nothing.
- A sheet without words, a dashboard, a made up chart.
- The light before the work is done, or twice.
- More than one bright Scene.
- A dark picture that turns white within a few Frames: what is pale comes up out of its own shadow.
- A hand, an arrow or a pointer: the glass does it.
- Letting the glass rest on a word that has to be read.

## The actor

The shape is Wispy, a small ghost of BrewedOps, drawn by the light itself. It is not under the MIT License of the rest: keep it for films about Wispy. Every other film puts its own thing in. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ shape: 'M0 -500 C ... Z', look })
```

`shape` is its outline as one SVG path, 1000 high, its middle at 0, 0, at most 1300 wide: a cup, a loaf, a drop, a bell. `motion.js` makes the glass from it, and the day that opens inside it. It has to be known by its outline alone, before the light comes: look at it once in black. Make it full and round: at least 300 thick at its thinnest, its middle solid, no hole smaller than 160, no spikes, or it does not bend what is behind it. No letters.

`look(g, { open, look, smile, now })` paints its colours over that shape in the same measures, for the moments when the light is on: large plain areas from edge to edge of the shape, and in the middle two eyes and a mouth. `open` (0 to 1) is how open its eyes are, `look` (`[x, y]`, -1 to 1) where they look, `smile` (0 to 1) the mouth. No shadows and no shine: the glass brings them. The colour of `look` is not violet, so that it stands out from the light behind it. The Scenes stay as they are: `seen` and `fill` bring the colours in and out.

## The examples

- `examples/scene-1.html`: one line, ten calls, and something clear goes by. The words on the sheets are `texts` of one Part.
- `examples/scene-2.html`: day: a line that is clear only where the glass has been.
- `examples/scene-3.html`: a list, put right row by row.
- `examples/scene-4.html`: the sheets lie one in the other, the light comes on, it looks at us.
- `examples/scene-5.html`: across its own name and into the corner, and the light goes out.
