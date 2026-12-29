# Room tone

Someone talks from a card under a stack of three bands. Each band is one problem, and each problem makes a sound you can see: it shakes its band, its own name, the picture of the speaker, and the line around the card. Each fix is a thing that happens **to the band** (a door shuts, a cloth falls over it, a string slides down). Then that band lies still, and a third of the line turns straight and green. When the line is whole there is silence, the bands leave, and the one good thing fills the picture.

Before any code, find: three problems that disturb the same wish, one **sound shape** for each (steady, repeating, in single blows), one thing that covers or shuts each band, and one object from the first fix that comes back at the end as a problem (here the keys in the fridge). Problems need no sound of their own: a leaking budget drips, a full inbox hums.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The page | `#14171b` |
| Band 1, 2, 3 | `#fbc414`, `#9cf2b8`, `#ff6b4a` |
| Words and sound on a band | `#14171b`; white on a dark picture |
| The part of the line that is calm | `#7dfbb0` |
| The part that shakes | `#f4f2ec` |
| Caption | `#ffffff` on `#050607` |

One flat colour to a band, and it is the colour of its picture too: a yellow fridge, a green quilt, red tiles. No fourth colour.

## Type

`Tone Sans` (Rethink Sans) and `Tone Mono` (JetBrains Mono), both in `fonts/`, loaded by `motion.js`.

- Name of a band: weight 800, tracking -0.04. 0.056 in a strip, 0.17 at a third, 0.27 to 0.33 when it has the stack to itself. One short word: 3 to 5 letters.
- Its number: `Tone Mono` 600, 0.027. What is done about it: 0.046, weight 700, white on a dark label 0.082 high.
- Caption: 0.04, weight 700, 1 to 3 words, on a strip 0.056 high. It is swapped in 1 Frame, never faded.
- Last words: 0.225, weight 800, one line, behind the speaker's head.

## Layout

For 9:16, from the top:

| What | From the top | Size |
|---|---|---|
| The stack | 0.121 | 0.867 wide, 0.96 high, 0.0125 between bands |
| A band that waits | | 0.128 high |
| The caption | 1.096 | 0.056 high |
| The speaker's card | 1.168 | 0.867 wide, down to the lower edge |

Corners are square, only the fridge is round. The stack never changes its height: when one band grows the others give way. In the hero Scene the card grows to the whole picture, and the speaker with it.

## Motion

- **Bands**: `motion.stack(part, weights)`, weights on a spring (stiffness 150, damping 19), at the first word of a rule. They push each other; nothing slides over anything.
- **A noise**: what it shakes jitters by 0.002 to 0.005 (`motion.buzz`), each letter for itself. Its shape is drawn again 24 times a second (`motion.wave`).
- **The slam**: a door closes in 0.34, `x ** 2.4`, and on that Frame the one tall band breaks into three (190, 17). The camera is knocked by 0.022.
- **Off**: the wave runs down in 0.42, slower and slower, like a motor. Then 0.5 of nothing.
- **Echo**: the word again, 4 times, 0.17 apart, each 0.112 lower and nearer to the ground's colour. The cloth falls over them in 0.34, `x ** 1.8`, with dust.
- **Drip**: a drop swells for 0.4, falls in 0.2, hits. The bands above are kicked up one after the other, 0.03 apart. On the string the same drop takes 1.1.
- **The line**: `motion.outline`. All of it is there from the start. The calm part grows by a third in 0.8, only after the fix.
- **The one good sound**: 1 s of nothing, the bands leave upwards 0.09 apart, the room goes dark in 0.7, then the word stands up behind the head as a wave 1.5 high (150, 12).
- **Things that are thrown** turn, fly in 0.4 and swing where they land: 24 degrees, dying at 2.2.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

26 to 30 s: promise 4.4, three rules of 4.7 to 5.2, the good sound 5.4, the joke 3.8. Something changes each 0.7 to 1 s, except three times: after each noise stops, 0.5; before the good sound, 1.0; on the last words, 1.2.

The last Frame is the first one: the door stands open and the key is in the hand.

## Avoid

- A band that is only a card with a text. Something must happen to it.
- Three problems that look and move alike.
- The line drawn as a plain progress bar that runs with the time. It moves only when something is fixed.
- Rounded cards, shadows under bands, icons.
- Words in the caption that are not said.

## The pictures

All in `kitchen/`, made from one 3D kitchen, so light and colour agree.

- `room`, `calm`: the place, 1296 x 1920, seen from the front with the back out of focus; `calm` is the same with the first noise switched off. `SPOT` in `motion.js` is where the speaker's eyes are in it. `quilt` hangs in the same view, with nothing behind it. `table` and `mic` stand in front.
- `fridge`, `door`, `keys`: band 1. The door is one picture turned about its left edge; `HOOK` is the rail the keys hang on. `tap`, `tap-string`: band 3, the same view without and with the fix. `TAP` is where the drop leaves and lands.

For your own problems, photograph each thing from the front on a ground of the band's colour, once with the problem and once with the fix, and give the wide shot to the band with `motion.cover`.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take for the whole film they are the start times of the Scenes, as in the examples.
4. Put the words in `SAY` at the times they are said: `[from, to, word]` in Scene time. A 1 as fifth value starts a new caption. Move the constants at the top of a Scene (`SLAM`, `OFF`, `LAND`, `HITS`) to the gestures.
5. `zoom`, `shiftX` and `shiftY` in the same Part set the picture. In the card the eyes belong at 0.35 below its upper edge, with 0.12 clear above the hair. In the hero Scene they are at 1.0 from the top.

The video brings its own room, so the kitchen, table and microphone are not drawn. Words and the big wave then lie **in front of** the video: keep them above the hair and beside the head, or give `behind` a cut-out of the speaker as a second video with nothing behind it and draw it last. Film in a warm, dim room with one lamp in the picture.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: at rest a whole number of screen pixels to one of the art (2 in the card, 3 in the hero Scene), never turned. The lamp lights its hair and the window its right side; both are set in `motion.studio`. `pose` is `[[from, name], ...]`, one pose to each thing it says; the names are at the top of the file. KAPE and its art belong to BrewedOps and are not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who wants quiet: it covers its ears, shuts the door, lies back when the line is whole. It has KAPE's place, size and light, and a new pose on the same Frames. KAPE is drawn in `studio` of `motion.js`: copy that function into a script of your own and draw yours where it calls `kape.draw`. Draw it whole, down to where the picture or the table cuts it off, with both hands to be seen and the light on all of it: a body that goes dark under the chest looks unfinished. Draw it in one script that every Scene loads: hair, skin, clothes and colours are the same from the first Frame to the last, also where it is small, printed or in a photo. Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it.

## The examples

- `examples/scene-1.html`: the odd advice, the keys fly, the door slams, three noises wake up.
- `examples/scene-2.html`: the hum shakes everything until it is switched off; why the keys are in there.
- `examples/scene-3.html`: the echo repeats its own name; a quilt falls over it, and in the room.
- `examples/scene-4.html`: three drops, each one a blow; a string, and the drop only slides.
- `examples/scene-5.html`: silence, the bands leave, one word as a wave, the title.
- `examples/scene-6.html`: empty pockets, the fridge falls back in, and the film can run on from its end.
