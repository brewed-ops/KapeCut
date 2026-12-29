# Whole year wash

Someone wants to forget one small moment, so they put the whole year in the wash. They sit in front of the machine and do nothing at all. Behind them the drum turns, the photos of twelve months fly out, round them and past the lens, and lose their colours on the way. Then: ding. All of it stands still in the air, and falls, white. In the drum lies one photo, as good as new. It is that one.

Before any code, find: one moment that is small, true to life and a little embarrassing, told by **two bubbles over one photo** (what was said to them, what they said), and what the months are: twelve months, the days of a trip, the versions of a product. If the moment needs an explanation, it is the wrong one.

**Only a few words from the user.** Then the moment is one that everybody in their place has had (the wrong name called out, the cake cut upside down), told as `we` or by the thing itself, never as a true story about a named person. When twelve months say nothing, the words on the floor are another row of twelve short ones of three to five letters, from their own days: `MON` to `SUN` and five more, or what is made, sold or played. The Parts are only text: change them, and keep their times.

Pictures are laid out at 1080 x 1920; other sizes are parts of the short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Tiles and machines | `#8fc2a6`, in the dark times `#36584c` |
| Words on the room | `#f8f1e0` |
| Words on the machine | `#10221b` |
| What matters: the last word, "You too!", the ding | `#f2583a` |
| Light out of the drum | `#ffc97d` |

The photos bring all other colours, one ground to a month, so the storm changes its colour as the year goes on. After the ding there is only white and the room.

## Type

`Wash Type` (Anybody, cut at weight 900 and width 84) in `fonts/`, loaded by `motion.js`. Tracking -0.03.

- Two lines at the top, from 0.09: 0.11 and 0.2 to 0.23. The second line carries the point.
- A month: 0.36, three letters, in the middle of the floor. The ding has the same size and place.
- In a bubble: 0.07 and 0.09 to 0.11.

## Layout

For 9:16. Everything stands on the middle axis: the drum at half the height, the head before it, so that the ring of the drum shows round it. The camera is 1.5 times nearer in the first and the last Scene, and at 1 to 1.16 in the storm. The floor below the bench, from 0.76 of the height, is free for the month.

The machine from near fills the picture; its mouth is 0.68 wide. The photo that matters is 0.7 wide.

## Motion

- **Words**: `motion.word`. Letters fall 0.028 apart, 0.13 each, and are pressed flat when they land. In Scene 2 the drum sucks them in, 0.3.
- **Into the lens**: the photo grows from 0.7 to 2.7 of the width in 0.8, `x ** 2.4`, and in the next Scene it falls from the lens into the drum.
- **The door**: 0.34, `x ** 2.2`, with a knock of 0.022. It opens in 0.55.
- **The drum**: gets faster all the time: 260 degrees for each second squared from near, 90 in the room.
- **The storm**: `motion.storm`. 132 photos and 84 more in the last seconds, each 1.7 to 2.7 long, the last ones half a second longer on its way: out of the drum, once round the one on the bench, then past the lens in the last quarter. Each turns about its own middle.
- **The months**: they roll like the drum, 0.2 each. January stays 0.7, December 0.2: `6.6 * (1 - (1 - n / 12) ** 1.35)`.
- **The washing**: colours begin to run at 3.9 and are gone at 6.9. First the colour, then the picture. Each photo pales in its own time; if all change in the same Frame, the picture flashes.
- **The ding**: all stops within 0.12, the light comes back in 0.1. 1.0 of nothing. Then each photo hangs on for up to 0.34 more and falls; the rest of the drum snows down.
- **Blur**: `motion.film` around every Scene. The face changes from Frame to Frame and never blurs.

## Pace

26 to 28 s: the wish 4.2, the machine 3.8, the storm 7.2, the ding 4, the one that is left 4.6, once more 3.6. The storm only gets faster, it has no pause; the ding has to come where one cannot follow any more. Real stillness: 1.0 in the air, 1.2 on the white floor, 1.4 on the empty room of the last Scene.

The machine turns again at the end, and the first Scene can follow.

## Avoid

- Any gesture of the one on the bench. A blink is the whole performance.
- A number that counts the year. The months do it.
- Photos that show the moment before the end of the storm.
- Coral anywhere else in the words.
- Water, foam or bubbles of soap: the photos are the wash.

## The pictures

All in `pictures/`, rendered in 3D for this film.

- `room`: the laundrette from the front, the back a little out of focus; `bench` stands before it. `DRUM` and `SEAT` in `motion.js` say where the drum and the seat are.
- `front`: the machine from near with its open mouth, `glass`: its door.
- `jan` to `dec`, `lunch`: photos, square. Replace them with yours under the same names: one thing in the middle, one strong colour behind it. `IN` in `motion.js` says in which of them KAPE stands; empty it for your own photos.

## The speaker

Scenes 1, 3, 4 and 6 have one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In these four Scenes:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins. Film one take: sit still for 30 s, look up once at the ding.
4. `zoom`, `shiftX` and `shiftY` in the same Part set the picture: the face in the middle, its eyes at 0.46 of the height, the head no wider than 0.3. Above the head 0.3 of the height stays clear for the words, below the knees 0.2 for the months.

The video brings its own room: the laundrette, the bench and the lamp are not drawn, the room only gets darker in the storm. Without a cut-out the photos behind the head would lie on it, so they must keep clear: raise the 30 in `flight` to 260, then they come from around the head. With a cut-out of the speaker as a second video with nothing behind it, draw it between `back` and `front` and leave the 30. A round thing behind you (a window, a lamp, a real machine) at the place of the drum is worth the search.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: 2 screen pixels to one of the art, 3 when the camera is at 1.5, never turned. The tubes light its hair, the drum its edges. KAPE and its art belong to BrewedOps and are not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** This is the usual case. Nobody talks to the camera, and KAPE stays out. Write one script, `mine.js` beside the Scenes, that every Scene loads after `style/motion.js`, and call it right after `motion.speaker(null)`:

```js
motion.yours({ figure, pictures })
```

`figure` draws the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who wants to forget: it sits and does nothing, only its eyes go up at the ding. The middle between its eyes is at 0, 0, the top of its head at -112, its seat at 214 and its soles at 270, its body 95 to each side. Draw it in plain colours in full light, round and simple, with dark outlines of one width: `motion.js` puts it in its place at its size and lays the light of the place on it, so draw no shadow and no light yourself. Draw all of it: head, body, two arms with hands, legs. `pose` is the name the Scene gives for each moment: keep the names and times of the examples, and give each at least another arm, mouth and brow. There is one pose, `sit`, from the front, its hands on its knees. The hair, skin, clothes and colours are the same in every Scene.

Without a voice there is no caption: leave `SAY` and its Part out, and let the large words tell it.

`pictures` is `{ jan: (g) => ..., ... dec, lunch }`, each drawn from corner to corner of a box of 400 x 400: one thing of this film in the middle, large, on one strong colour, no two the same. The names stay, also when they stand for something else. `lunch` is the one that keeps its colour: the moment itself, readable without its bubbles. Draw all thirteen, or the photos of the example stay in.

## The examples

- `examples/scene-1.html`: the wish, the photo and its two bubbles, into the lens.
- `examples/scene-2.html`: twenty-six photos in the drum, the door, it turns.
- `examples/scene-3.html`: they sit down; January to December.
- `examples/scene-4.html`: ding, nothing, and white paper.
- `examples/scene-5.html`: the door opens on the one that is left.
- `examples/scene-6.html`: the empty room, and once more.
