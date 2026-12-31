# Look closer

The speaker sits in a train and says: you keep looking far away. Look closer. The camera takes that at its word. It flies into the postcard on the table, and there they stand at the harbour of the postcard. Then into the lamp of its lighthouse, then into the glass bell on the desk up there, where a toy train goes through the snow. In its window sits somebody who waves. It is the speaker, in the train where it began. Start right here.

It is one flight with no cut in it. Every place is really inside the one before, so one can see the next place, and the one after that, the whole time.

Before any code, find: the thing people **look for far away** although it is with them (their first customer, an idea for the next video, time); the **two or three places** they look in, each named in two or three words with a "not"; and the **last words**, two or three, that are the place where the film began. If the last words could not be said in the first Scene too, it is the wrong film for this Style.

Pictures are laid out at 1080 x 1920; sizes are parts of the short side `S`, places of holes parts of the width and the height. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Words, everywhere | `#fff1d6` with a soft dark shadow |
| The train | mahogany `#5a2413`, velvet `#1f5a47`, evening in the window |
| The harbour | sky `#78a9b4` over a warm horizon, the lighthouse red and white |
| The lantern room | night `#1c3a66`, dark red, one warm lamp |
| The village | snow and blue dusk, small warm windows, the red carriage `#b3272f` |

Warm, light, dark, cold: two places after each other never have the same light. That is how one knows on a phone that one has arrived.

## Type

`Closer` (Bricolage Grotesque, 800, narrow), loaded by `motion.js` from `fonts/`. Small letters, no full stops. The first line 0.092 to 0.14, the word that counts 0.15 to 0.21. Two lines at most and never over the eyes. Each word comes when it is said.

## Layout

For 9:16.

| What | Where |
|---|---|
| The words | from 0.09 to 0.72 S, in the upper 0.36 S |
| The speaker, head and chest | the `speaker` Part: 0.6 x 0.96 S from 0.09, 0.36 S, left of the middle |
| The next place | always at the right, where the hand can point at it: the holes are `PLACES` in `motion.js` |
| What stands before the speaker | a table, a wall, a desk, the toy train: from 0.77 H down |

A hole has the form of the Frame, or one could not land in it.

## Motion

- **The dive** (`motion.steps` and `way`): one point of the picture stays where it is and all the rest goes away from it, by the same factor in the same time, so it looks like one steady flight. It starts slowly, rushes in the middle and comes to rest. 1.5 to 1.75 long, the last one 2.4. The picture turns with the postcard, which leans by 5 degrees.
- **A step nearer** (`PUSH`): on a stressed word the camera goes 2 to 5 parts of 100 of the way, spring (300, 24). So the dive has begun before it is seen. The words stay where they are in a step.
- **The words** stand nearer to the camera than all the rest: in a dive they fly past first.
- **The edge** of a hole throws a shadow into it, and there is glass before it. Both are gone when one is inside.
- **Blur**: `motion.film` around every Scene. The speaker's pose and mouth change between two Frames and never blur.

## Pace

23 to 25 s: far away 5, closer 4.1, closer still 4.4, the window 5.4, right here 4.2. Each time: arrive, a rest of half a second, a few words, go. The rests are as important as the flights: where the camera flies all the time nobody is in any place.

In the last place it is still for longest. No words, snow, a thinking face, until they see who sits in that window, at two thirds. Then the longest flight.

The end is the start: the same table, the same postcard, and the same look into the distance.

A cut from Scene to Scene is no cut: a Scene ends with k = 1 of its way and the next begins in that place with k = 0. So the poses at the end of one are the poses at the start of the next: `acts` holds what is done in all four places, look at both when you change one.

## Avoid

- A dive for each sentence. Three or four in the film.
- Words during a dive.
- A hole behind the speaker or at the left, where they stand.
- A place that is only a ground. Each has something before the speaker and something behind them.
- Naming the last place early.

## The speaker

Every Scene has one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** Copy the video into the Project folder. In each Scene:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('../speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. With one take they are the start times of the Scenes, as in the examples: 0, 5, 9.1, 13.5 and 18.9. A take with pauses: give each Scene the second at which its first word is said.
4. The words come 0.04 before they are said: `from` of the Part, and `TIMES` for the words in it. `PUSH` on the stressed words, `DIVE` from the end of the last word. When a Scene gets longer, change `TOTAL` with it and the end of `DIVE`, which is always `TOTAL`.
5. `zoom`, `shiftX` and `shiftY` (pixels) in the same Part set the picture in the Frame. It covers all of it. Put the face a little left of the middle, the eyes at 0.4 of the height or lower, so that the words have room over the hair.

**How to film it.** Upright, sitting at a table, from the head to the table, the head no wider than a third of the picture, two hands' widths free over the hair and more room at your left (the right of the picture) than at your right. A quiet ground. Look into the distance with a hand over the eyes; point at the table at your left on "closer"; look there and be startled; look into the camera for the last words. Sit still between the sentences, for the same moment is seen in all the places.

**With no cut-out** the person keeps their own room in every place. What stands before them changes: the table with the postcard, the harbour wall with the lighthouse, the desk with the glass bell, the toy train in the snow; and each place has its own light, laid over the video as `tint`. The flight, the holes and the end are the same, so nothing of the idea is missing.

**With a cut-out of the speaker**, a `.webm` with alpha: `motion.speaker(kcVideo('../speaker.webm'), { cut: true })`. Then they sit in the places themselves: before the train's window, under the harbour's sky, in the lantern room at night and in the snow. It gives each arrival a second surprise. The cut-out ends below the edge of the table, so film to there.

The sound of the video does not play: give it as an Audio file.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 4 screen pixels to one of the art where it speaks, and in a dive it grows with its place. `pose` is `[[from, name], ...]`; the names are at the top of the file; those that begin with `bust` end at the chest and are only for the train, the harbour and the village. `say` moves the mouth, `blink` shuts the eyes. KAPE belongs to BrewedOps and is not under the terms of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about, a customer, the maker or the thing itself with two eyes, in one script that every Scene loads, and call it where `place` in `motion.js` calls `kape.draw`: the middle between the eyes at `x`, `y`, the head 150 and the shoulders 110 art pixels wide, down to 200 under the eyes. It does the same: looks into the distance, points, waves from the window, sees itself. Without a voice leave `SAY` empty.

## The place

`room/`, rendered in 3D for this film. Each place is two pictures of 1.25 the width and height of the Frame: what is behind the speaker, and `-front`, on a clear ground, what stands before them. The hole is left empty in the front and `PLACES` says where it is, how wide, and how it leans.

Other places: keep the four holes and change what is round them, or set the hole's middle and width in `PLACES` to where your picture has its phone, window, frame or mirror. A hole narrower than 0.13 of the width takes too long to fly into, one wider than 0.32 hides the speaker. The fourth place looks into the first: only that makes the end the start.

## The examples

- `examples/scene-1.html`: the train. You keep looking far away; look closer, and into the postcard.
- `examples/scene-2.html`: its harbour. Not there; closer, and into the lamp of the lighthouse.
- `examples/scene-3.html`: the lantern room at night. Not here either; closer, and into the glass.
- `examples/scene-4.html`: the village in the snow. Somebody waves from the train's window.
- `examples/scene-5.html`: the train again. Start right here, a sip, and a look into the distance.
