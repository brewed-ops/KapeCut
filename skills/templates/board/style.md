# One rule

A black board hangs over a speaker in a card. Each rule that lands on it makes it longer, and the speaker's card gets what is left: first half the picture, then a strip with two eyes in it. Then a red pen strikes the rules out, they fall past the speaker, the board springs up, and one rule stays. The board's weight is the story. It is never only a place for text.

Before any code: find what everybody is told too much about, write up to ten rules of 2 to 4 words that sound right, and hide the one that matters among the first three. Two of them may contradict each other. The last words are that one rule.

Sizes below are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The board | `#050506`, a grey light behind the title, a brown one at its foot where the room shines up |
| A rule | `#141518` to `#2b2d32` and back, words `#ffffff`, number `#8d8f94` |
| The pen, and the edge of a rule | `#e3132c`. Nothing else is red |
| The room | lamps `#ffb066` from the left, `#2fb9c6` from behind at the right, all else nearly dark |

## Type

Two faces, both in `fonts/`: `Board Sans` (Archivo, 750 to 900, tracking -0.045) and `Board Serif` (Instrument Serif Italic, 1.17 times as large, tracking -0.028).

- One word of a line is in the serif, never two. Write it `*so*` in the text of a Part. It is the word that carries the meaning, and the only one the pen may circle.
- Title 0.086 and 0.112, two lines, close: 0.085 from line to line.
- A rule 0.05, its number 0.036.
- The caption 0.056, one or two words at a time, the ones being said.
- The last words: serif 0.4, behind the head; heavy 0.29, in front of the chest.

## Layout

From the top, for 9:16:

| What | From the top | Size |
|---|---|---|
| Title | 0.17 | 0.86 wide |
| The first rule | 0.425 | 0.875 wide, 0.096 high |
| Each next one | 0.107 further down | ten at most |
| The caption | 0.041 under the board's end | |
| The speaker's card | 0.128 under the board's end | 0.875 wide, down to 0.11 above the lower edge, corners 0.05 |

`motion.split(low)` gives all of it for a board that reaches down to `low`. The card is never less than 0.14 high. The head stands out 0.062 above the card while there is room, and not at all when it is squeezed.

## Motion

- **Title**: words come in from the right by 0.34, each over 0.42, `1 - (1 - x) ** 4`, 0.09 apart. `motion.title`.
- **A rule lands**: it shoots in from the right in 0.18, speeding up, and stops dead. The board gives way under it on a spring (420, 19), the letters of the title jump, the speaker goes down with the card.
- **The gaps get shorter**: 0.69, 0.65, then 0.6, 0.47, 0.38, 0.3, 0.24, 0.2.
- **Silence**: 1.5 with nothing but one blink in the strip. The joke is there. Do not cut it short.
- **Struck out**: a stroke of 0.17, slowing down. 0.13 later the rule hangs on one end, then it falls, turning, in front of the speaker, and the board jumps up (260, 17). Again the gaps get shorter: 0.4, 0.25, 0.18, 0.15, 0.14.
- **The pen**: `motion.pen(g, points, how far, width)`, nine hairs that split and dry up. `motion.ringed` gives a ring, `motion.spot` the place of the serif word.
- **Ring to ring**: the camera goes into the ring for 0.58, ever faster, and cuts to the same ring as large as the picture.
- **Time stops**: at the hit of the last word all that falls slows to a twentieth for 3.6. Then it runs again, and the last piece covers the lens. The black of it is the board.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

24 s: three rules 4.8, the speaker full screen 1.6, seven more and the strike 7.9, the one that matters 5.1, the end 4.7. Under 2.5 words a second. The hero moment is the last word landing, at three fifths. At the end one more rule tries to come in and is sent away: the film can begin again.

## Avoid

- Long rules. Four words fit, six do not.
- A red that is not the pen: no red buttons, arrows or badges.
- A glow around words.
- A strike while the speaker does nothing. Each has a gesture on its Frame.
- A flat ground behind the speaker. The room is out of focus, with small lamps in two colours.
- Both words of a pair in the serif.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins: 0, 4.8, 6.4, 14.3 and 19.4 for one take.
4. Put the words in `SAY` at the times they are said, `[from, to, words, 1 when stressed]` in Scene time, and the actions (`LANDS`, `IN`, `CUTS`, `KNOCK`, `NO`) on the gestures.
5. The video fills the card and is cut at the middle of its height. `shiftY` in the `speaker` Part (pixels) moves it so the eyes stay in the strip when the card is at its lowest; `zoom` makes it larger.

A video has its own room, so `room/back.webp` is not drawn. Film in a dark room with a warm lamp at one side and something blue or green behind. The face goes in the middle third, the eyes at two fifths of the height, both hands free.

Nothing cuts a person out of a video here, so the head does not stand out above the card, and the words of `scene-4.html` that lie behind KAPE would lie behind the whole video. Move them to `front`, and keep them clear of the face: `Use` and `fresh` above the hair, `beans.` on the chest. With a second video of the speaker that has a clear ground (a `.webm`), draw that one in `front` first and the words between the two. The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, never smoothed, stretched or turned. It moves by changing its pose on the Frame of a word or a blow. `pose` is `[[from, name], ...]`; the names are at the top of the file. The lamps of the room fall on it: `roomLight` in `motion.js` holds where each stands and its colour, so change them with the room. KAPE belongs to BrewedOps and is not under KapeCut's own terms like the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one all the rules fall on: it is pushed down, ducks, holds its head and throws both arms up when the pen comes. It has KAPE's place, size and light, and a new pose on the same Frames. KAPE is drawn in `scene` of `motion.js`: copy that function into a script of your own and draw yours where it calls `kape.draw`. Draw it whole, down to where the picture or the table cuts it off, with both hands to be seen and the light on all of it: a body that goes dark under the chest looks unfinished. Draw it in one script that every Scene loads: hair, skin, clothes and colours are the same from the first Frame to the last, also where it is small, printed or in a photo. Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it. The rules are advice everybody has heard, never a claim about the user.

## The room

`room/back.webp` (864 x 1536) is a 3D picture, out of focus; `room/front.webp` the table in front, with nothing behind it; `room/beans.webp` eight pictures of the thing that falls, in 4 x 2 fields of 240. For another subject, change the beans first: eight views of one small thing, lit from the left and with a cold edge at the right.

## The examples

- `examples/scene-1.html`: the title, three rules, the card gets lower with each.
- `examples/scene-2.html`: the speaker as large as the picture; the board's edge comes down.
- `examples/scene-3.html`: seven more rules, silence, the red pen, one rule stays and gets a ring.
- `examples/scene-4.html`: that rule, huge, behind and in front of the speaker, while time stops.
- `examples/scene-5.html`: the board goes up, a sip, one more rule tries it.
