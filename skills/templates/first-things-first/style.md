# First things first

Someone sits at a table before sunrise and reaches for the thing they want. Heavy words fall between the hand and the thing: three points first. Each point is a number of empty glass, and doing it is what fills it: the curtain opens and morning runs into `#1`, water is poured into `#2` and drunk out of it with a straw, `#3` has to be waited for, drop by drop. Then they get it, and the biggest word of the film fills up while they drink.

Before any code, find: the **treat** that is in reach from the first Frame (a coffee, a parcel, a finished cake, the send button), three points of **one word**, and for each what **runs into its number**. The picture of the filling is the proof of the point: if you cannot say what fills it, the point is too vague. One of the three is a wait, a stop or a no: there nothing happens for a while, and that is the joke.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, heights marked `H` of the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Before sunrise: cloth, room | `#1f3d48` to `#4d8089`, darker at the edges. The face and the words read at once, also on a small phone |
| All words and the line round a number | `#ffe6c4`; a big word comes in at `#8d6a4c` and is lit in 0.2 |
| `#1`, light, and the one word "first" | `#ffbe2e`, rays `#fff0b0` |
| `#2`, water | `#3aa0dc`, surface `#c9efff`, depth `#1f78bd` |
| `#3`, and the last word: coffee | `#a4511c`, surface `#eab873`, depth `#74320f` |
| The treat, the stripes of the straw | `#e8541c`, nowhere else |

The words are pale, so the chest has to be dark: navy, black, dark green. Flat colours in the glass, no colour that runs into another.

## Type

Both in `fonts/`, loaded by `motion.js`.

- `First Heavy` (Anton), capitals: one or two words, 0.168 to 0.215, the last word 0.232 and drawn 1.38 times as high as wide (`tall`). A box in a Part is as high as the capitals, its foot is what they stand on.
- `First Hand` (Delicious Handrawn), small letters: the little words between, 0.088 to 0.094, once 0.115 in yellow. Each word stands a little off the line and a little turned.
- A number: `First Heavy` 0.292, only its line, 0.02 of its size thick.

The big word is what one would shout, the small ones are what one mumbles before and after it. Never two big words from different sentences at once.

## Layout

For 9:16. The words are on the chest, never on the face, and all end at 0.72 S: right of that the phone apps put their buttons. A word too long for that is another word.

| What | Where |
|---|---|
| Eyes | 0.375 H in the wide shot, 0.36 H in the near one |
| Number, left | from 0.112 to 0.42 S, its foot at 1.16 S |
| Small words over the big word, right of the number | from 0.39 to 0.44 S, the big one stands on the number's foot |
| Edge of the table | 0.693 H, `motion.TABLE` |
| The treat | on the table at the right, its foot at 0.835 H, 0.3 high, in front of the speaker |

Under the table's edge lies only what may be covered by an app: the treat, a plate, and at the end the three numbers.

## Motion

- **Rise** (`motion.big`): letters 0.026 apart come up 0.62 of their size on a spring (330, 23) and are lit on the way.
- **Slam** (`motion.big`, `how: 'slam'`): letters 0.035 apart fall from outside the picture in 0.16, `x ** 2`, are pressed flat by 0.3 and rock out. The table gets the blow: `knock`, 0.013. The treat jumps, the camera shakes, the hands fly up on that very Frame.
- **Going**: words and numbers go down behind the table in the last 0.18 before their end, `x ** 2`. So the chest is empty when the next number is drawn.
- **Small words** (`motion.small`): one by one when they are said, up by 0.42 of their size in 0.26, `1 - (1 - x) ** 3`, grey first.
- **The number** (`motion.vessel`): the line draws itself in 0.42. `level` is how full it is, `slosh` how wild. Its surface never lies quite still.
- **Curtain** (`motion.curtain`): 0.34, `x ** 2.2`, past its place and back; the cloth's foot comes after its top. The light follows 0.1 later, reaches the number at 0.24, a wave of warm light with it (`motion.burst`), and the eyes last: the hand goes up at 0.42.
- **Water** (`motion.pour`, `motion.splash`, `motion.straw`): poured for 0.84, drunk in four gulps 0.24 apart. Each gulp can be seen going up the straw.
- **The wait** (`motion.drop`): three drops 0.6 and 0.7 apart, then 1.1 of nothing but two blinks, then the one that fills it.
- **Camera**: it breathes by 0.0025. A new sentence is a cut to the nearer or the wider shot, a fourth nearer. It moves (`push`) only when it wants something: 0.085 nearer to the treat with the hand, and thrown back by the words; thrown back by the light; 0.02 nearer with each gulp; 0.06 in the long silence, and let go by the last drop; 0.1 into the sip. `at` is the spot it goes to.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

22 to 25 s: the promise 3.9, the points 4.2, 4.8 and 5, the treat 5.8. Two or three words a second. Each point has the same order, number, word, deed, small words, and each deed has another tempo: one pull, four gulps, a wait.

The hero moment is the sip, at about four fifths: the whole picture goes warm, and the last word fills. Hold it 0.9 when it is full. Then the numbers run empty, the curtain shuts, and the hand is on its way to the treat again: the last Frame is the first.

## Avoid

- A number that is filled before the point is done, or a bar, a tick or a ring instead of it.
- Words on the face, or a caption under all this: the words on the chest are the caption.
- Whole sentences in capitals.
- The treat out of the picture before it is taken.
- Glow round the words. Light comes from the window.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 3.9, 8.1, 12.9 and 17.9. A take that is longer or has pauses: give each Scene the second at which its first word is said.
4. Put the words in `SAY` at the times they are said, `[from, to, word]` in Scene time. Then the Parts: a big word starts 0.04 before it is said, one that slams 0.16 before (it lands on the voice), and `times` of `motion.small` are the starts of its words. Last the deeds, on the gestures: `SLAM` where the hand leaves the treat, `PULL`, `FROM`, `GULPS`, `DROPS`, `SIP`. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture. The film covers the whole Frame and is cut at the sides; put the eyes at 0.37 H and the chin above 0.49 H. `VIEW` cuts to the nearer shot also with a video.
6. In `scene-3.html`, `LIP` is where the mouth is, of the picture's width and height: the straw ends there. It needs a still head for 1.3; when the mouth moves away, start `GULPS` after it has come to rest.

**How to film it.** Upright, at a table, the camera at the height of the chin, from the head to the table's edge, a hand's width free above the hair. A plain dark top without print. The treat stands on the table at the right of the picture, near the camera, and is really there. The hands rest on the table and stay below the chest while a point is made; they leave it for four gestures: reach for the treat and pull the hand back, throw both hands up, drink through a straw that is not there (lips round, still), take the treat. A window at the left is a gift. Film it bright: `motion.js` makes the night itself, by laying dark blue over the video until `day` comes.

**With no cut-out** nothing else is to do: number, words, water, straw and drops all lie before the speaker. The room, the curtain, the table and the mug of this Style stay away, as the video has its own. What stays is the night, the wave of light, the blows that shake the picture, and the cuts. At their end words and numbers then fall a little and are gone, as there is no edge to go behind. Leave the lower third to the table, there the three numbers land at the end.

**With a cut-out**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then the person sits in the room of this Style, behind its table, with the curtain behind and the mug before them. Film them down to the belt; what is under the table's edge is hidden. Light from the left, softly from the front.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: always a whole number of screen pixels to one of the art, 4 in the wide shot and 5 in the near one, never smoothed, stretched or turned. `pose` is `[[from, name], ...]`; the names are at the top of the file, and `reach` is the one whose hand lies on the table. `say` moves the mouth, `blink` shuts the eyes. The poses are KAPE in a dark blue pyjama top, made for this film. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `scene` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, the chest dark and free, both hands to be seen, drawn down to 165 under the eyes, where the table hides it. It has the same poses on the same Frames: reach, both hands up, one finger, a hand over the eyes, drink. Without a voice leave `SAY` empty.

## The place

`room/`, rendered in 3D for this film: `day` the window; `shut` and `lit` the cloth by night and by day; `table-` and `mug-` by `dawn` and by `sun`. The two of a pair are made from one camera, so one fades into the other. Another treat: a picture of it on a clear ground in both lights, saved over `mug-dawn.webp` and `mug-sun.webp`, its foot at the lower edge; `MUG.h` in `motion.js` is how high it is. When it does not steam, `hot: 0` in `cup`.

## The examples

- `examples/scene-1.html`: the hand goes for the mug, three words fall in its way.
- `examples/scene-2.html`: `#1`. The curtain is pulled, light runs into the number and into the eyes.
- `examples/scene-3.html`: `#2`. Water is poured into the number and drunk out of it.
- `examples/scene-4.html`: `#3`. A wall of four letters, three drops, silence, one more.
- `examples/scene-5.html`: the sip, the last word fills, the three numbers land, and it is night again.
