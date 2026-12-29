# Coffee crime

Someone tells a true story from a place where stories are printed. The story is about a thing that cannot be held: here the smell of coffee. It is one line of ink. It leaves the cup in the first second, runs over a sheet, along the small print of a newspaper, across the edges of a comic page and out of a chimney. Two men look for it. Then the camera goes back, the whole town smokes, and the line writes its own name. All of it was a sheet on the drying line behind the speaker.

Before any code, find: a story that is **true** (look it up, twice), the year it began and the year it ended, who wanted to stop what, and what the line is. It must be something that escapes: a smell, a song, a rumour, a kite string. Its name is one word of 4 to 7 letters.

**No true story at hand.** When the user gave none and you cannot look one up, never make one up: no year, no king, no "in the old days". Print the user's own small one as if it were history. The newspaper carries what they told you in their words, the years become "one morning" and "the next day", and what cannot be stopped is their own thing: a smell, a song, the rain.

Pages are drawn 1080 wide; other sizes are parts of the picture's short side `S`. Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Paper | `#efe5cf` |
| First ink: the line by day, print, writing | `#1d130c` |
| Second ink: the law, its men, the word that hurts | `#1d3f73` |
| The line and the words by night | `#f6ecd6` |
| Lit windows, pins | `#eda63f` |

Two inks, like a cheap press. The second one belongs to one side of the story only. No red pen, no yellow marker.

## Type

One family, `Ink Type`, with three hands, told apart by weight. Fonts are in `fonts/`, loaded by `motion.js`.

- `motion.PEN` (100, Nothing You Could Do): what is said. 0.1 to 0.14. Written from the first letter to the last in 0.5 to 1.
- `motion.PRESS` (400, Rozha One): what is printed, and the word that counts. Headline 0.16, alone 0.19 to 0.29. Small print 0.03.
- `motion.COMIC` (700, Bangers): only on the comic page. 0.1 to 0.25, turned by 2 to 8 degrees, with the first ink 0.035 off behind it.

A line is written, then its last word is printed below it, 1.5 to 2.5 times larger. No more than two lines at a time.

## Layout

For 9:16. The speaker sits right of the middle, eyes at 0.7 of the width and half the height. A sheet hangs left of them (`motion.SHEET`), half as wide as the picture and of the same shape. In the first Scene the words are on the sheet, in the last one they are on the dark bench, at 0.74 to 0.95 of the height.

The newspaper fills the picture when it is whole. The comic page has three tall pictures, each about as high as the screen when the camera is on it. On the wall the houses take the lower half and the word the upper one.

## Motion

- **The line**: `motion.ink` along a `motion.way` of points. Thick on the way down, thin on the way up, pointed at its ends; at the cup it sways like smoke. It runs ahead of the camera, and it does not stop at the edge of a picture.
- **Print**: `motion.press`. A word comes down from 1.5 in 0.07, with too much ink for 0.3.
- **Into the paper**: from the room into the empty foot of the sheet, 9 times nearer in 1.0, `x ** 2.6`. The next Scene begins on paper, near.
- **From one face to four hundred**: the camera goes into the eyes of the printed man in 1.05 and comes out of the same face among all of them in 0.75.
- **From picture to picture**: 0.4 on the comic page, the camera 10 to 16 per cent further off on its way.
- **The rise**: from one house to the whole town in 2.3, evenly in `log` of the zoom. The windows light up in rings around the first house. The line writes its word in 2.75 and is ready 0.2 after the camera stands.
- **The way back**: the room comes in around the sheet in 1.25, `1 - (1 - x) ** 3.2`, the speaker from the right.
- **Blur**: `motion.film` around every Scene. Poses and steps go by `motion.now`, once a Frame.

## Pace

26 to 29 s: the claim 4.4, the newspaper 4.4, the comic page 5.4, the question 3.8, the answer 6, home 4.4. The comic page is the loudest part; right after it comes the dark with one lit house and one second without a word. Still moments: 1 on the whole newspaper, 1.2 after the question, 1.2 on the written word, 1.4 at the end.

## Avoid

- A story that is nearly true. Say only what a historian would sign; leave out what is not sure.
- Filler text in the newspaper. Someone will stop the film and read it.
- The line as an arrow or an underline that comes from nowhere. It is always the same one, and it comes from the cup.
- More than three pictures on the comic page, or speech bubbles.
- The line across a word or a face: lead it round them.
- Showing the word before the line writes it.

## The pictures

All in `pictures/`, rendered in 3D for this film.

- `loft`: the room, with the back out of focus. `SPOT` in `motion.js` is the height of the speaker's eyes in it. `bench` stands in front.
- `page`: plain paper. `cork`: the wall, darkened when it is drawn.

The newspaper, the comic page, the houses and the sheet are drawn by code: Scene 2 holds the text (`COPY`), Scene 3 the three pictures, `motion.wall` the town. `PENS` in `motion.js` has the letters c, o, f and e in one stroke. For another word add its letters there: points from left to right, 0 the line they stand on, -1 the height of an o, the last point where the next letter begins.

## The speaker

Scenes 1 and 6 have one line for it:

```js
motion.speaker(null) // KAPE
```

**A person instead of KAPE.** When the video says the words the film ends on, let it say them there: cut to that second, and do not only write them. Copy the video into the Project folder. In Scenes 1 and 6:

1. Load KapeCut's helper before `motion.js`: `<script src="/kc-video.js"></script>`
2. `motion.speaker(kcVideo('speaker.mp4'))`, the path as seen from the Scene file.
3. In the `speaker` Part, `startAt` is the second of the video at which this Scene begins.
4. `zoom`, `shiftX` and `shiftY` in the same Part set the picture: the eyes at 0.7 of the width and half the height. The left half down to 0.55 of the height is for the sheet: it lies **in front of** the video, so no hand may reach into it.
5. Set each word's `from` to the moment it is said, and begin `smell` at the thing in your hand: its first point is the rim of the cup.

The video brings its own room, so the loft and the bench are not drawn; sit at a dark table, or move the last words above the head. With a cut-out of the speaker as a second video with nothing behind it, draw it in `front`, before the line: then the sheet hangs behind you, as it does behind KAPE. In Scenes 2 to 5 your voice goes on under the pictures. The men in blue ink stay drawings: change `motion.printed` to your own drawing if the film is not about KapeCut.

**KAPE.** `kape.js` draws it from the pictures in `kape/`. It is pixel art: at rest a whole number of screen pixels to one of the art (3 at the bench), never turned. The low sun lights its left side. `pose` is `[[from, name], ...]`, one pose to each thing it says; the names are at the top of the file. KAPE and its art belong to BrewedOps and are not under the MIT License of the rest: keep it for films about KapeCut, and put the user's own video in for all others.

**No video, and not a film about KapeCut.** Then nobody talks to the camera, and KAPE stays out. Draw the one the film is about: a customer, the maker, or the thing itself with two eyes. It is the one who has the thing that escapes: it holds it in Scene 1 and has it back in Scene 6. It has KAPE's place, size and light, and a new pose on the same Frames. KAPE is drawn in `loft` of `motion.js`: copy that function into a script of your own and draw yours where it calls `kape.draw`. Draw it whole, down to where the picture or the table cuts it off, with both hands to be seen and the light on all of it: a body that goes dark under the chest looks unfinished. Draw it in one script that every Scene loads: hair, skin, clothes and colours are the same from the first Frame to the last, also where it is small, printed or in a photo. `SAY` is the voice: leave it empty, and let the words come at their own times.

## The examples

The story is that of the coffee sniffers of Prussia: from 1781 only the king's own roasters could sell roasted coffee, about 400 old soldiers were paid to smell who roasted at home, and in 1787, after the king's death, it was over. The number is not the same everywhere: Wikipedia says about 400, another page says 200 at the outset. The film shows the first one; say "about 400" when you tell it.

- `examples/scene-1.html`: the claim on the sheet, the smell leaves the cup, into the paper.
- `examples/scene-2.html`: along the small print, the headline, the man in the picture.
- `examples/scene-3.html`: four hundred of him, what they are for, and how they do it.
- `examples/scene-4.html`: night, one lit house, two men and a question.
- `examples/scene-5.html`: every house, and the word. The year it was over.
- `examples/scene-6.html`: it was a print all the time, and the cup is still warm.
