# It was me

Someone sits behind a laptop at night, both paws on its mouth. One line stands above: "I made a thriller." The lens falls into its eye, and in the eye is the film. The film is a real one: a cookie, a shadow, a crime, a trail, a torch. Then the torch finds the thief, the lens comes back out of the screen, and the one behind the laptop has crumbs on its face. The same line, turned round, ends it: "It was me."

Write the story in one sentence before any code: who watches, what they made, what the film is about, and what the last shot of the film says about the one who watches. If the film is not worth watching without the laptop, start there.

**Only a few words from the user.** The film is then about the thing they make or sell: it was there, it is gone, who was it? The one who watches made it, or could not wait for it. That works for bread, plants, a seat in the front row or the last ticket. The first line stays in the shape `I made a ...`, up to 0.94 `S` wide, and the last one answers it.

Sizes are parts of the picture's short side `S` or height `H`; in the film, a cookie is 1 from middle to edge. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The room | `#070304` to `#2b110c`, a lamp out of focus behind it `#ff6020` and `#ffc46e` |
| What the screen throws on things | `#a9c4ff`. It goes out when the lid shuts, and the lamp `#ffb06a` takes over |
| Metal | `#6d6a70` to `#c99a68`, keys `#141216` |
| Film, the table | window light `#9ed1ff` from behind, a warm lamp `#ff9e33` low from the right, wood `#2b150a` |
| Film, dough and chocolate | `#6b300f` to `#c77530`, `#0e0502` with a hard shine |
| Film, the floor | a torch `#ffdca7` and nothing else, words `#dbccad` |
| The line | `#fff6e8` |

Cold light means the film, warm light means the room. No other colour comes in.

## Type

Night Serif (Young Serif), one weight.

- **The line**: 0.1 S, one row, its foot at 0.18 H, up to 0.94 S wide. It stands still while the whole world moves behind it; that is what makes it a claim.
- It breaks when the film takes over: the letters fall one after the other, 0.012 apart. The last line drops in letter by letter, 0.022 apart (spring 420, 19), as the culprit stands up.
- **On the floor**: three words of 2 to 4 letters, 1.66 wide and 2.4 long each, painted on the boards. The torch reads them out one by one: "WHO", "ATE", "IT?".
- No captions, no buttons, no player bar.

## Layout

- The one who watches: 0.49 S wide, in the middle, its lower edge behind the lid at 0.735 H.
- The laptop: 1.6 by 1 of screen, seen from 2.9 away and 0.34 to the side, rolled by 5 degrees. Screen in the middle third, keys below, the line above.
- The film works in both shapes: all that matters is in the middle 0.56 of its height, and it opens its view by 1.3 when the picture gets narrow.
- After the turn everything stands straight and in the middle, like a photo for the police.

## Motion

- **Paws to the mouth** at 0.12, spring 300, 17. The body stretches by 7% and settles.
- **Into the eye**: from 1.95 to 4.25 the picture grows 30 times and more, by the same factor each moment, not by the same amount. The pupil shows the laptop, small at first, without an edge until it fills the picture.
- **Into the screen**: from 7.3 to 8.75, straight along the light. The shadow of the thief comes over the cookie at the same time, so the dark arrives when the screen's edge is gone.
- **The crack**: after 0.3 of dark and still. 0.16 apart at once (spring 700, 30), then one more unit in 4 seconds. Threads of chocolate sag and tear one by one. Crumbs fly from the middle, slower and slower.
- **The trail**: the lens walks 5 a second over the crumbs, with a small step at 5.2 rad/s. The torch leads by 2.6.
- **Found**: the torch lifts in 0.6, it chews for half a second more, its eyes open in 0.08, and then nothing moves.
- **The lid**: two paws come over its edge, it falls in 0.42, faster and faster, and bounces by 3 degrees.
- **Depth of field**: the lens of the film is open 0.03 to 0.05, sharp at one distance only. Each Frame takes 8 to 12 pictures from other places in the lens, over 0.02 of time.

## Pace

25 s in four Scenes that join without a seam. 2 of a frozen stare, 2.3 of fall, 3 of slow cookie, 1.4 of dark, the crack at 9, 4 seconds in which a tenth of a second passes, 4 of walking, the find at 17.6 (69%), a second and a half without a move. Then short comic beats: up, "It was me.", paws down, lid shut, one more bite.

## Avoid

- A film that is only colour and blur. It needs a victim, a crime and an answer.
- White pictures or hard cuts between dark and bright: the film goes through black, in at least 0.25.
- More than one line at a time above the laptop.
- The culprit's face before the torch lifts. A dark shape at the end of the trail is right.
- A happy face while the film runs.
- Shine on dough or wood. Only chocolate, eyes and metal shine.

## Making it yours

`motion.js` holds it all: `FILM` is the shader that paints the film (`cookie`, `crumbs`, `ghost`, `thief`), `film(f)` says where its lens is at second `f`, `room` builds the laptop, `watcher` the first shot. The two lines and the words on the floor are Parts in the examples. For your own film, change `film` and the shapes, or draw a video of yours on the screen instead: `develop` only has to leave a texture. It paints with WebGL 2.

The one who watches is Wispy of BrewedOps, drawn by `wispy.js`; its art is not under the MIT License of the rest, and the shape `ghost` in the film is Wispy too. Keep both for films about Wispy. Every other film brings its own: write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ actor, paw: '#f0bf98', reel, treat, crumbs: ['#5a3a1a', '#e0b070'], sticker })
```

- `actor(g, { pose, since, look, blink, eyes })`: the one who watches, in a box 200 wide and 186 high: its soles in the middle of the lower edge (100, 186), its body from 38 to 162, its eyes at 70, 64 and 130, 64, each 21 wide and 29 high. When `eyes` is false leave them out: the film paints them there, large and black, with the laptop in them. Leave the arms out too, the film puts two hands on its mouth, in the colour `paw`. Dark outlines, one width.
- `reel(g, f, wide)`: the film on the laptop at its second `f`. The middle is at 0, 0, it is 1000 high and `wide` wide (562 when it fills the picture, up to 1600 on the screen): paint the whole ground, and keep what matters within 270 to each side. It has the four shots of the example, and goes black by itself between them:
  1. 0 to 5.4: the thing, alone on a table at night, large, lit from one side. From 2.4 on a shadow with two raised hands comes over it.
  2. 5.4 to 9.6: the crime from near and in slow motion. It breaks, tears or is lifted, and pieces fly. Something moves all the time, slower and slower.
  3. 9.6 to 14: a torch in the dark goes along a trail, and reads three short words on the floor, one after the other. The words of the Part `floor` belong to the cookie film: with a `reel` leave that Part out and draw the words here.
  4. 14 to 16: the light goes up, and there sits the one who watches, with the thing. Call `actor` for it, so it is the same one. It chews, its eyes open, and then nothing moves.
- `treat(g, bitten)`: what is left of the thing, in its hand, its middle at 0, 0, 54 wide. `crumbs`: the dark and the light colour of what it left behind, on the keys and on its face; `null` when there would be none. `sticker(g)`: the thing as a sign on the lid, its middle at 0, 0, 236 wide.

Give the reel depth, as it stands beside a room with a real lens: a gradient of light on every ground, a shadow under every thing, two or three tones to a shape, dust in the light, dark corners. Flat shapes on one colour look like another film.

## The examples

- `examples/scene-1.html`: the stare, the fall into the eye, the film begins on the laptop.
- `examples/scene-2.html`: the shadow, the dark, the crack in slow motion.
- `examples/scene-3.html`: crumbs on the floor, three words, the torch finds the thief.
- `examples/scene-4.html`: out of the screen, up from behind the lid, the lid shuts, one more bite.
