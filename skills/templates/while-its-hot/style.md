# While it's hot

One speaker, one place at dusk, and one large number that hangs behind the head and is the lamp of it all. It says how hot the coffee is. Every photo that is taken costs some degrees, so the light of the whole place goes from orange over magenta to blue, while the photos fill the air around the speaker. When the wall of pictures is perfect, the number is out. The second time nobody takes a photo.

Before any code: find what runs out while somebody does the wrong thing. It needs one number everybody understands without a word (heat, minutes, money, battery), a thing to do that costs it, and a moment when it is too late. The number has to be true or plainly made up: degrees, minutes, how many are left on the tray. When the user gave none, count something of a single evening (`12` left, `5` minutes), never a price or a claim. Then write the film backwards from the dark.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

The number makes the colour. `HEAT` in `motion.js` holds the steps, `motion.heat(degrees)` gives what lies between them:

| Degrees | The light it throws | Its face | How strong |
|---|---|---|---|
| 92 | `#ff8420` | `#fff3dc` | 1 |
| 66 | `#ff4a26` | `#ffdcc2` | 0.85 |
| 52 | `#d23a8e` | `#ffc4dc` | 0.62 |
| 40 | `#6a4ee0` | `#c3b4ff` | 0.45 |
| 27 | `#3a53c0` | `#7d8cc4` | 0.16 |
| 20 | none | `#39415a` | 0 |

Words are `#fffaf2`, prints have a frame of `#f6f1e6`. The place itself is a blue evening with small warm bulbs. No other colour is added.

## Type

Two faces, both in `fonts/`: `Hot Sans` (Sora, 600 to 800, tracking -0.05) and `Hot Serif` (Bodoni Moda Italic, 500, 1.12 times as large, tracking -0.035).

- The number: Sora 800, 0.42 to 0.455, tracking -0.07.
- One word in the serif at a time, 0.27 to 0.64. Write it `*so*` in the text of a Part. The sans beside it is 0.09 to 0.1, never more than a third of it.
- The caption 0.052, one to three words, only where no large word stands.

## Layout

Four layers, from far to near. Everything belongs to one of them:

| Layer | What | How far it goes when the camera goes 1 to the right |
|---|---|---|
| The place | `place/a.webp`, out of focus | 0.55 to the left |
| The air | prints, then the number, then words behind the speaker | 0.15 to 0.25 to the left |
| The speaker | feet on the floor, 0.93 of the height down | stays |
| Near | the table with the cup, words before the speaker | 0.5 to the right |

The foot of the number is always a little behind the hair, and no more than its foot: three quarters of it can be read in every shot. A figure with a hat or high hair moves the number up by as much. A line that has to stand above the number (posting places need the top free) goes in front, on the legs, instead of pushing the number down. Words behind the speaker stand so that the head hides a third of them at most: if a word cannot be read any more, it goes higher or to the front. Words in front stand on the legs or the chest, never on the eyes.

## Motion

- **Behind**: words come out from behind the body, 0.72 of their size, on a spring (230, 22), 0.09 apart. **In front**: they come from the camera, 1.75 times as large, on a spring (340, 25). `motion.weave` does both, `near: true` is the front. They leave the way they came.
- **A click**: its light falls on the figure and on what is near the phone, up in 0.05 and down in 0.4 (`motion.click`). The sky, the ground and the picture as a whole stay nearly as dark as they were. The number shakes on its wires and loses degrees. A print springs out of the phone and flies to its place in the wall (90, 15).
- **The storm**: the clicks get closer, from 0.62 apart down to 0.06. Only some of them flash, never more than three in a second: more can hurt people. The rest only add a print.
- **The number** changes between two Frames and never blurs. Under 45 degrees it flickers.
- **It goes out**: half a second of stutter, then dark for 1.3.
- **It burns again**: on, off, on, off, on within 0.21, and up to 62 in 0.55. The light pushes: every print loses one corner, then falls, turning, in half a second; one in four comes past the camera.
- **The camera** goes sideways 0.07 to 0.12 in every shot, and closer by 0.02 to 0.09.

## Pace

25.3 s: ninety-two degrees 4.7, the storm 6.2 in four shots, cold 4.1, the wall falls 5.9, on the sofa 4.4. The slowest moment is the sip: 1.0 without a word. The hero moment comes right after, at 15.6, three fifths in.

## Avoid

- A light on anything but the number. It glows because it is the lamp; words and frames never do.
- A number that only stands there. If it changes, the light on the floor, the plants and the speaker changes with it.
- Words on the eyes or the mouth, and two serif words at once except in the one sentence of the film.
- Photos that do not belong: twelve of the same thing from different sides are the joke.
- A flash that makes the whole picture bright, or one more than three times a second. Never lay white over the picture.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. This Template lives from what is behind and before the speaker, so it wants a video with a clear ground: a `.webm` with alpha, cut out before. Copy it into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.webm'), { cut: true })`, the path as seen from the Scene file. `cut` puts the place, the number, the prints and the words behind the person.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins: 0, 4.7, 10.9, 15 and 20.9 for one take.
4. Put the words in `SAY` at the times they are said, `[from, to, words, 1 when stressed]` in Scene time, and the actions (`CLICKS`, `TAKEN`, `SIP`, `LIT`) on the gestures.

Film the whole body, the eyes at 0.95 and the feet at 1.65 from the top, one hand free for the phone. Light the person from behind and above with one lamp, in front only softly, or they will not stand in the dusk. `shiftX`, `shiftY` (pixels) and `zoom` in the `speaker` Part move and size them.

**With no cut-out** leave `cut` away. The video fills the picture and has its own room; nothing can stand behind the person. Then keep the face in the middle third at 0.8 to 1.1, leave the upper 0.6 of the video plain for the number, move every `motion.weave` from `between` to `front`, and let the prints hang only at the sides (`ORDER`, columns 0 and 4). The light of the number does not fall on a video. Give the sound as an Audio file: that of the video does not play.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, never smoothed, stretched or turned. It moves by changing its pose on the Frame of a word or a click. `pose` is `[[from, name], ...]`; the names are at the top of the file. The number, the evening and the flash fall on it: `evening` in `motion.js` holds where each lamp stands. Mind the cup: while it stands on the table no pose may hold one, and `sip-cold` is the sip without steam. KAPE belongs to BrewedOps and is not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** This is the usual case. Nobody talks to the camera, and KAPE stays out. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.speaker(null)`:

```js
motion.yours({ figure, shots })
```

`figure` draws the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who does the wrong thing while the good one gets cold or runs out. In the examples it holds up a phone; any other thing in the hand does as well. The middle between its eyes is at 0, 0, the top of its head at -112, its soles at 270 (214 on the sofa, where it sits), its body 95 to each side. Draw it in plain colours in full light, round and simple, with dark outlines of one width: `motion.js` puts it in its place at its size and lays the light of the place on it, so draw no shadow and no light yourself. Draw all of it: head, body, two arms with hands, legs. `pose` is the name the Scene gives for each moment: keep the names and times of the examples, and give each at least another arm, mouth and brow. In `card` it holds the phone, or that thing, in front of it at -30, 60. The hair, skin, clothes and colours are the same in every Scene.

Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it.

`shots(g, n)` draws picture `n`, 0 to 11, from corner to corner of a box of 400 x 500: the same thing of this film twelve times, from other sides, nearer, further, with another ground. One function with twelve sets of numbers is enough. The cup on the table goes: `table: 'bare'` in `motion.scene`, and `thing: (g) => ...` draws yours where it stood, its foot at 0, 0, 100 wide; `hot: 0` when it does not steam.

## The place

Each view in `place/` is there twice: `a.webp` is the terrace at dusk, `a-glow.webp` the same view with nothing on but a white lamp where the number hangs. `motion.js` gives the second one the colour of the moment and adds it as light. `b` is the sofa, `cup` and `bare` are the table with and without the cup, on a clear ground, half as wide again as the rest. For another place make both of each from one camera. `shots.webp` holds the twelve photos, 4 x 3, each 4 to 5: put the user's own in.

## The examples

- `examples/scene-1.html`: the number at its hottest, one picture, one more.
- `examples/scene-2.html`: four shots, the wall fills up, the light turns blue.
- `examples/scene-3.html`: the sip, one word, the light goes out.
- `examples/scene-4.html`: a new cup, the light comes back, the wall falls, the sentence.
- `examples/scene-5.html`: on the sofa, and one degree less.
