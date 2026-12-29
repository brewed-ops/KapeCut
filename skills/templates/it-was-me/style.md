# It was me

Someone sits behind a laptop at night, both paws on its mouth. One line stands above: "I made a thriller." The lens falls into its eye, and in the eye is the film. The film is a real one: a cookie, a shadow, a crime, a trail, a torch. Then the torch finds the thief, the lens comes back out of the screen, and the one behind the laptop has crumbs on its face. The same line, turned round, ends it: "It was me."

Write the story in one sentence before any code: who watches, what they made, what the film is about, and what the last shot of the film says about the one who watches. If the film is not worth watching without the laptop, start there.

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

The one who watches is Wispy of BrewedOps, drawn by `wispy.js`; its art is not under the MIT License of the rest, and the shape `ghost` in the film is Wispy too. Keep both for films about Wispy, and put your own actor in for any other.

## The examples

- `examples/scene-1.html`: the stare, the fall into the eye, the film begins on the laptop.
- `examples/scene-2.html`: the shadow, the dark, the crack in slow motion.
- `examples/scene-3.html`: crumbs on the floor, three words, the torch finds the thief.
- `examples/scene-4.html`: out of the screen, up from behind the lid, the lid shuts, one more bite.
