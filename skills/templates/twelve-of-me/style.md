# Twelve of me

One person asks: post it? Let's vote. The picture comes apart into tiles, the tiles turn over, and on every one sits the same person: twelve of them, and each has an opinion. Three speak up. Then they vote, faster and faster, and the wall is red with "no". One tile has not turned. All the others turn back to look who that is. I say yes. One is enough: it leans on the wall, the yes knocks over tile after tile, and behind it the wall closes to one picture again. Posted.

The wall is the actor. Everything that happens is a tile that turns over: the faces, the votes and the line that is said.

Before any code, find: the **question**, two words, that somebody asks themselves again and again; **three excuses** of two words that everybody knows (not yet, bad light, who cares?); and what the one **yes** does, in one word that is the end of it: posted, sent, booked. If a yes of one voice would be a bad idea, this is the wrong Style.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| The one picture, and the line over it | mint `#b4dcc6`, letters `#14251f` |
| The line while they vote | `#173a30` and `#14251f` in turn, letters `#fff6e2` |
| No, everywhere | `#ee4326` |
| Yes, everywhere | `#19a35b` |
| Behind the twelve | six light colours, `C.seats` |
| Between the tiles | `#081712` |

Red and green are kept for the votes. Nobody wears them and nothing else has them.

## Type

`Board` (Big Shoulders, 900), high and narrow, loaded by `motion.js` from `fonts/`. Small letters. One line of two or three words, up to 0.3, always in the first row; a vote is one word on one tile, 0.27. It is on the tiles, so the gaps go through it as on a board at a station. That is right; do not move words to miss a gap.

## Layout

For 9:16. The wall is 3 tiles wide and 5 high, 360 x 384 each.

| What | Where |
|---|---|
| The line | the first row, from 0.09 to 0.72 S |
| The twelve | the four rows under it, seat 1 at the upper left, seat 12 at the lower right, the number small in the corner |
| The one who says yes | seat 5, in the middle and in the upper half |
| The one picture | the whole wall, the face in the rows 2 to 4 |

## Motion

- **A tile turns** (`motion.wall`, `faces`): over its middle, spring (260, 19), dark as it leans over, bright as it comes up. It is over after 0.2 and rocks for as long again. `faces(i)` is a list of what the tile has shown and since when; to turn one, add to its list.
- **The wall opens and closes** (`gap`): 0 is one picture without a line in it, 1 a wall. It opens in 0.16 and shuts in 0.12 with a bang that shakes all by 0.02.
- **Who speaks** comes 0.14 out of the wall, with a shadow under it (`pops`).
- **The vote**: eleven tiles in 1.25, each sooner after the one before, and the number in the line counts them.
- **The wave** (`motion.away`): a tile turns 0.12 later for each tile it is away from the one. 0.6 after it the next wave follows, and that one brings the picture.
- **Camera**: it only goes nearer to the one while nobody moves, by 0.07, and jumps back when they speak.
- **Blur**: `motion.film` around every Scene. Tiles blur as they turn; faces and mouths change between two Frames and never do.

## Pace

23 to 25 s: post it 4.6, eleven say no 5.6, one says yes 4.6, one is enough 5.2, the next one 4.4. Quick talk, then the vote as a drum roll, then nothing: eleven red tiles, and one person who looks round. Keep that still for a second. Nobody turns before it is over.

The hero moment is the wave, at two thirds. It has to be started by something small: one tile that leans on the others.

The end is the start: one picture, a new question, and the wall opens again. This time the first yes is quick.

## Avoid

- Tiles that turn for the look of it. Each one is a vote, a face or a word.
- All tiles at once. There is always one that begins.
- More than three excuses, or one that needs explaining.
- The one yes as a hero. They are the same person as the others and only a little less afraid.
- Text on the faces.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 4.6, 10.2, 14.8 and 20. A take with pauses: give each Scene the second at which its first word is said, less 0.3.
4. The line turns 0.1 before it is said: `TURNS`, the times in `TALKS`, `SAYS`, `ASKS`. The votes start when the last excuse is out. When a Scene gets longer, change `TOTAL` with it.
5. `zoom`, `shiftX` and `shiftY` (pixels of the whole picture) in the same Part set the picture, on the tiles too. The face has to be whole on one tile: eyes at 0.42 of its height.

**How to film it.** Upright, the face in the middle and no wider than a third of the picture, from the head to the belt, an even light. Ask the question into the camera. Say each excuse as somebody else: one with a hand at the forehead, one looking up, one with open hands. Then sit still for four seconds and only look round. Lift a finger for "I say yes", and be pleased at the end. All twelve show the same moment of the video, each nearer or farther and some from the other side, so big moves are seen twelve times: that is funny, use it.

**With no cut-out** the twelve keep their room, each tinted with its colour, and the line has its own row over the picture. Nothing of the idea is missing.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then each sits before a clear colour, the one who says yes before green, and in the one picture they stand before the mint with room over the head. The wall looks calmer and the faces are found faster.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 2 screen pixels to one of the art on a tile, 6 in the one picture, 4 where it lifts both arms, never smoothed or stretched. Here each of the twelve has a pose of its own: `SEATS`, and `LOOKS` for who looks where; `flip` turns one round. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `whole` and `seat` in `motion.js` call `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide. On a tile only the head and the chest are seen, so give it six faces rather than six poses. Without a voice leave `SAY` empty.

## The examples

- `examples/scene-1.html`: post it? The picture opens, and there are twelve of them.
- `examples/scene-2.html`: not yet, bad light, who cares? Eleven say no.
- `examples/scene-3.html`: the wall is red but for one. The others turn round. I say yes.
- `examples/scene-4.html`: one is enough. The wave, and the wall shuts: posted.
- `examples/scene-5.html`: next one? The wall opens again.
