# Stand-in

This is a stand-in, not a designed style. It proves the way from the style screen to a first Scene. Follow it as you would a real one.

## Colours

| Use | Colour |
|---|---|
| Ground, every Scene | `#e9e6df` |
| Words | `#1d1c1a` |
| The one block or bar of colour | `#3f6f8f`, with words on it in `#e9e6df` |

No other colour, no gradient, no shadow.

## Type

`Style Sans` (Geist, in `fonts/`), loaded by `motion.js`. Weight 600. Sizes are parts of the picture's short side `S`: a single line 0.105, a list 0.095. Left aligned. One line is at most about 16 characters; split a longer one.

## Layout

One idea in a Scene, in the middle of the height, starting `0.38 S` left of the centre. At least half of the picture stays empty.

## Motion

- Words rise half their own size into place as they fade in: `motion.words`, 0.5 s, ease `settle`.
- Blocks open from their left edge: `motion.block`, 0.5 s, ease `settle`.
- Things come in one by one, about 0.3 s apart, the first within 0.15 s.
- Nothing leaves. A Scene ends in a straight cut. Nothing moves while it is read.

## Pace

2 to 2.5 s a Scene. All of it is in place by 1.2 s, then it holds.

## Avoid

Bounces, turns, camera moves, outlines, icons, more than one coloured thing in a Scene.

## The examples

- `examples/scene-1.html`: one opening line over a bar.
- `examples/scene-2.html`: a list of three.
- `examples/scene-3.html`: a closing line on a block.
