# Heavy words

Words are things with weight here, and one small actor has to deal with them. It wants one thing, is kept from it, loses its patience once, and gets it. The film is that story; the words are what it stands on, holds up and breaks.

Before any code, write the story in one sentence: who wants what, what falls on them, what breaks, what is left. If the actor could be taken out and the film still worked, the story is not there yet.

**Only a few words from the user.** Then the promise is theirs in 3 to 5 short words, and what attacks is the ordinary thing in its way, that everybody in their place knows (`now`, `more`, `later`). The notes are what people really say to somebody like them, in their language, without names of persons, prices or claims. The card in the dark is one piece of their work: what it is, how long it takes (made up, plainly round), and what the work makes, line by line. The name is the one they gave; without one, the thing itself in one word.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The pale half: the ground | `#f6f4ee`, a little lighter at the top, a little darker at the floor |
| Words on it | `#0b0d18` |
| A line that is no longer the newest | `#c9c6ba`, back to ink when the whole line is read |
| The deep half: the ground | `#040819` with one soft light of `#2b3cf6` around the actor |
| Words on it | `#f7f7fc` |
| The one colour | `#2b3cf6`: the headband, the button, a stroke through what is done |

The pale half is the noise, the deep half is the calm. The film goes from one to the other once, through a break, and does not come back. No other colour except on small notes. No gradient in a word.

## Type

`Heavy Sans` (Host Grotesk, in `fonts/`), loaded by `motion.js`. Weight 600, tracking -0.045 of the size, so letters nearly touch.

- A stamped word: 0.27 to 0.4, each line its own size, so the block is a shape and not a list. One small line (0.13) between large ones makes them look larger.
- The one shout: 0.6, at most three signs.
- The thing that attacks: 0.46.
- On a card: the task 0.056, the numbers 0.19.
- Under the name at the end: 0.084, weight 500.

Left aligned, 0.075 from the left edge, up to 0.85 wide. Set the lines so close that the next one fits under the letters above it.

## Layout

- Words and the actor stay between 0.27 and 1.17 from the top, clear of what a platform lays over the picture. Under that is the floor, or what waits in the dark.
- The actor is 0.27 to 0.28 wide. It always touches something: it stands on a letter, on a button, against a stem. A soft shadow says where.
- Leave room at the right end of a word for the actor to stand. It may cover a stamped word on its way, never at rest.
- The dark half has depth: cards that wait below, each smaller and dimmer, splinters near and far that drift.

**For an app (9:16 with `platforms`).** Only what has to be read, and the actor's face, goes into the free area. Do not make the world smaller to fit in: a word may be set in shorter lines, but the block still fills the free area from side to side, the attacker still comes in over the edge, and the notes still pile up from edge to edge. Give the Part `paper` `full: true`, and `floor`, the y at which things stand: then the floor shines, and what stands on it is seen upside down in it, down to the lower edge.

## Motion

Everything is a push from something else. Nothing fades in, nothing slides in by itself.

- **Stamp**: the actor lands, the word is pressed out flat under it (0.05 of its height), stands up in about 0.1 past its height (spring 620, 19). The letters under the feet go first, the others 0.09 later for each 1 S away, each tipped away from the foot. `motion.stamped`.
- **The pile**: with each stamp, what is there is shoved up one line (spring 420, 26), and turns pale.
- **Hops**: 0.22 to 0.36 in the air, a crouch of 0.11 before, longer with speed, flat on landing, then a swing out (25 rad/s, gone in 0.3). `motion.hops`.
- **Slam**: letters drop from above the picture in 0.17, one 0.013 after the other, squash by 0.4. `motion.dropped`.
- **Shove**: the big word leans 0.03 back and forth before it goes; the letter that is touched moves first and hits the next.
- **Avalanche**: 26 notes, closer and closer together, 0.2 in the air each; the last one falls like a leaf in 0.75.
- **Burst**: a blow of 0.1, then almost no time passes for 0.7, then it goes on. The word stands behind it.
- **Break**: cracks for 1 Frame, plates that hang for 0.5, then they rush past as the actor sinks. `motion.shot` paints what breaks, `motion.shatter` breaks it, words and all.
- **Rise**: in the dark, words come up from behind the edge of the card (spring 230, 17), letter after letter, and go back the same way when the work starts.
- **The page**: what the work makes comes up out of the card like paper out of a typewriter, one line every 0.32, each with a knock (spring 420, 20). Done, it is torn off and hangs in the air until the next card. Its lines are `texts` of its Part.
- **Rollers**: numbers turn, the slow ones snap over at the end of each step. `motion.rollers`.
- **Camera**: `motion.shake` for each hit, along the way of the hit, 0.004 to 0.034. A slow push of 7% while nothing else moves. No other camera move.
- **Blur**: `motion.film` around every Scene. It draws a fast Frame 3 to 18 times and averages; the lens is open for 0.024.

## Pace

22 to 25 s, five Scenes. Hits come 0.3 to 0.55 apart, then one hold of 1 s or more where nearly nothing moves. There are three holds: the finished line, the push against the big word, the heap with one paw. While it works the picture is quiet but never still: lines appear, minutes run. The break is at about two thirds of the way in, and it is the loudest thing in the film.

Each cut has a reason you can see: the floor drops away and the next Scene has the fall; a shadow grows and the next Scene has what throws it; it leaps out at the top, the camera goes after it, and the name comes down with it. The last Frame is the actor at the lens, and so is the first; it comes there out of the light, half dark, so the picture does not jump to white.

## Avoid

- A word that nobody pushed, dropped or stamped.
- More than 5 words in the picture before the last card, small notes aside.
- The actor beside the text, smiling at it.
- A hold with nothing alive in it: it breathes, blinks, one thing still swings.
- A glow on a word, sparks for joy, a second colour.
- More than one break.
- A dark picture that turns white within a few Frames: what is pale comes up out of its own shadow.
- A word cut off by the edge while it can be read, or the actor at rest on a letter that is needed to read it.

## The actor

`wispy.js` draws Wispy, a small ghost of BrewedOps. Its art is not under the MIT License of the rest: keep it for films about Wispy. Every other film puts its own actor in. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.page()`:

```js
motion.yours({ actor, arm: ['#3b2416', '#4f9a5a'] })
```

`actor(g, { pose, since, now, look, blink, hands })` draws it in a box 200 wide and 186 high: its soles in the middle of the lower edge (100, 186), its body from 38 to 162, its eyes at 70, 64 and 130, 64. A person, an animal, or the thing itself with two eyes and two short legs. It is 0.27 wide on pale paper and in the dark: it has to be seen on both, so not white and not blue. Large head, one strong colour of its own, dark outlines 6 wide, no fine lines. `hands` says where its two hands are now, `{ L: [x, y], R: [x, y] }` in the same box: lead both arms from the shoulders (60, 122 and 140, 122) there, so that it really touches what it touches. `look` moves the pupils and the face. The film hops, leans, squashes and lights it: draw it upright, in one place, in plain colours, with no shadow and no light of your own. The poses it is given: `fright`, `ready`, `proud`, `stern`, `strain`, `squeeze`, `cheer`, `idle`, `talk`, `droopy`: at least other eyes, brows and another mouth for each. Hair, skin, clothes and colours are the same in every Scene. In Scene 2 it stems both hands against the big word, in Scene 3 one arm comes up out of the heap: `arm` is its line and its sleeve.

## The examples

- `examples/scene-1.html`: a line is stamped out word by word; a note lands on the actor and the floor goes.
- `examples/scene-2.html`: two lines slam in, one huge word attacks, is held and shoved out.
- `examples/scene-3.html`: the avalanche, the heap, the shout, the break. The words on the notes are `texts` of its Part.
- `examples/scene-4.html`: one card in the dark, its button stamped, time that rolls by, a page that gets written, the next card.
- `examples/scene-5.html`: the name, with the actor as the dot of its i (without an i it stands on the middle letter), one line, one more note that is sent away, the leap to the lens. It is short on purpose: 3.6.
