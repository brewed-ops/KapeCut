# Built in the dark

A dark room, a lamp, a laptop with an empty editor on it. A finger presses return. Arrows with names come in, more and more of them, and build a film in ten seconds. Then all of them meet in one bright point, and the film they made takes over the laptop's whole screen: a storm round one product, four doors, four worlds with one large word each, a shelf, a logo.

You do not write this film Scene by Scene. You fill in one file, `film.js`, and all of it follows: the worlds, and also the clips, small pictures, names, code and log in the editor while it is being built. The camera, the times and the curves are fixed. They are what makes it good.

Times are seconds. The laptop's screen is 16:9 and has its own measure: % of its width and height.

## How to make one

1. Copy `examples/film.js` and the four Scenes to the Project folder, under the same names (`film.js`, `scene-1.html` to `scene-4.html`). In each Scene every `../` becomes `style/`. The `film.js` line stays as it is: it now loads yours.
2. Fill in `film.js` from top to bottom with [the values](#the-values). Paths of pictures are as seen from the Scenes: `logo.png`.
3. Set `"fps": 60` in `project.json`. For another length see [Pace](#pace), for another shape of picture see [Layout](#layout).
4. Look at stills: Scene 1 at 1, 5 and 9; Scene 2 at 0.7, 1.3, 2.2, 3.2 and 5; Scene 3 at 0.6, 2.2, 3.7 and 5; Scene 4 at 1, 2, 3.7 and 5.

A mistake in `film.js` (a place, shape or picture that is not there) stops the Scene and says which one.

## The values

**When the user gave only a few words**, decide in this order, each from the one before:

1. The product: the one thing people come for. A bakery's loaf, a repair shop's wheel, an app's sign.
2. The bits: the small thing there are hundreds of when that product is made. Beans, leaves, nuts, coins, stars.
3. The four words: one sentence of four words that is true of them, best with a verb: "We Fix Your Ride", "Baked Before You Wake" (longer than four: put two short ones together). Each word up to 7 letters. The third is parted by the figure, half on each side: 2 to 6 letters.
4. The four worlds: where the bits come from, where they are worked, a cool clear place, where it is sold. Neighbours differ in ground colour and in light: day, fire, cold, indoors.
5. The doors: four shapes from their trade, none twice.
6. The shelf: five things they really make.

Never make up a price, a number, a name, a place, a prize or a customer. Ask, or leave it out: every text but the title may be `''`. For the title take what the user says about themselves; without anything, "*[their name]* made this" with their own name.

| Value | What it is |
|---|---|
| `title` | One line over the room, all the way through. `*bold*`, the rest is lighter. Up to 22 letters |
| `second` | Comes in at 4.3. A line with one word in a pill, `Comment [CUT] and I will show you how`: the word people write, or a web address the user gave. Up to 46 letters |
| `name` | The film's name in the editor, small letters and hyphens |
| `tone` | The film's own warm or cool colour, of medium brightness: rings, dust, dark grounds and the last picture are mixed from it |
| `product` | `{ thing, color, label }`: stands in the middle of the first picture. `label` up to 6 letters, or `''`. `labelColor`, and for a cup `fill` |
| `bits` | `{ thing, color }`: the storm, the hill, what lies about in every world |
| `open` | `{ sky: [top, middle, bottom], sun }` of the first picture |
| `words` | Four times `{ text, color, side }`. `side` is the depth of the letters, a stronger tone of the same light |
| `hill` | The figure's first picture: `{ sky: [4 from top to bottom], ground, hills: [2] }` |
| `worlds` | Four times `{ place, look }`, see [Places](#places) |
| `doors` | Four times `{ shape, color }`. The colour is that of the light line; `body: { thing, color }` when the solid thing should be another |
| `figure`, `friend` | See [Who is in it](#who-is-in-it) |
| `parts` | The machine that floats apart: `body`, `metal`, `accent`, `wood` are its colours, `tool` a thing that hangs at its corners four times (`null`: a filter with a handle), `dials` two short texts the user gave or `[]`, `hint` the words under the button |
| `items` | What stands on the shelf: 5 to 13 times `{ thing, color, name }`. The camera stops at the first five and says their names. Name up to 14 letters. Without a shelf at least three are still needed, they appear in the other pictures |
| `shelf` | `{ board, count }`: its colour, and the small word before 1 to 5 (`'No.'`), or `''` |
| `logo` | `{ mark, name }`, see [Logo](#logo) |
| `room` | Only when the user wants another: `{ wall, light: [outside, between, middle], lamp }`. The wall is then painted in these colours; without it, it is a picture, which looks better |

### Things

A `thing` is one of these names, for `product`, `bits`, `items`, `tool`, and `body` of a door:

- Solid: `bean`, `ball`, `ring`, `coin`, `box`, `loaf`, `leaf`, `cup`, `glass`, `jar`, `bottle`, `can`, `bag`, `wheel`, `bush`, `tree`, `house`, `tower`, `block`, `plank`
- Cut out of an outline, as thick as a biscuit: `drop`, `heart`, `star`, `bolt`, `gear`, `wrench`, `chat`, `play`, `book`, `camera`, `tag`, `flower`, `spark`
- `{ path: 'M0 0...' }`: your own outline, in any units. One closed line, holes as further lines. Draw what the trade is known by. As a value: `product: { thing: { path: '...' }, color: '#...' }`
- The name of a picture with a clear ground (`bottle.png`), for `product` and `items`: it becomes a plate with a thick edge. Not for `bits`.
- A name from `things` in `film.js`: `things: { pan: ({ THREE, color, std, mesh, group, tube, slab }) => group(mesh(tube(1, 0.2), std(color, 0.4))) }`, about 2 units high, its middle at 0.

`bits` need a form that reads at a finger's size: `bean`, `leaf`, `coin`, `ball`, `ring`, `star`, `gear`, `bolt`, `heart`. Give them a deep colour, clearly darker than every sky and ground they fly before: pale ones look like paper snow.

### Places

`look` holds only what differs from the place's own colours.

| Place | What it is | `look` |
|---|---|---|
| `land` | Fields and a path under a sky | `sky` (4), `ground`, `path`, `rows` (a thing that grows or stands in rows: `bush`, `tree`, `house`, `flower`), `dots` (fruit on it, or `null`), `plant` (one large one at the left, or `null`) |
| `tunnel` | Inside something round that turns, light at its end: a drum, an oven, a pipe | `wall`, `ribs`, `light` (3, from the middle out) |
| `blocks` | A wide cool plain with large things standing about: ice, a city, a store room | `sky` (4), `ground`, `stand` (`block`, `tower`, `box`, `tree`, `bottle`), `tall` (1; 2 for towers), `pool` (a shining puddle, or `null`) |
| `shop` | Behind the counter: tiles, shelves, lamps | `wall`, `tile`, `counter`, `shelf`, `lamp`, `goods` (a thing or a list), `colors` (up to 5), `machine` (`false` without the one at the right) |

A place may come twice with other colours and things. Any of them takes its own `bits`. For one of your own write `places: { yard: { make, live, dust } }`; `make({ kit, ...look })` gives a world as those in `PLACES` of `worlds.js` do. Keep the middle free: the word and the figure stand there.

### Who is in it

`figure` holds pictures with a clear ground, whole and upright: `close` (head and shoulders, looks to the left), `sit`, `world1` to `world4`, and `stand` for every one that is missing. So one picture is enough: `figure: { stand: 'me.png' }`. At least 700 pixels high. `world1` looks best with an arm out to the right, `world2` in a jump, `world4` has its left arm up and stands behind the counter. Pixel art becomes little blocks when you add `pixels: true`; everything else is puffed up softly.

`friend` is a second one, a pet or a colleague: one picture, or `{ stand, close, hill, world3 }`, of which only `stand` is needed; `null` for nobody. `world3` stands upright beside the figure, the others sit.

- **A real person**: only a picture the user gave, cut out, not changed in any other way.
- **Drawn**: draw one yourself, in code, to a canvas, and save it as PNG. The whole body, thick outline, light from the left.
- **Nobody**: `figure: null, friend: null`. Then the product is the star: it sits on the hill, stands in all four worlds, and the first things of the shelf come past the camera in the opening. This is the best choice when there is no good picture. A weak drawing is worse than none.

KAPE and the cat in `figures/` and the cat, hands and wall in `room/` belong to BrewedOps and are not under the MIT License of the rest: keep KAPE and the cat of `figures/` for films about KapeCut. The room is part of every film made with this Template and stays. The same goes for the door and the thing called `mark` and for KapeCut's mark as a logo. The cat behind the laptop (`cat`) is only a shadow and may stay.

### Logo

- Drawn: `mark: { box: 64, parts: [{ path, color }, ...] }`, the paths of an SVG with its box. Two parts or more fly together from both sides.
- A picture with a clear ground: `mark: 'logo.png'`.
- None: `mark: null`. The name alone, larger. Never draw a logo for somebody who has none, and never use the shape of a door as one.

`name` is one to three pieces, `{ text, color }`, on one line. Light on dark: `tone` darkened is the ground.

## Colours

The room never changes with the film: wall `#6b3f04`, light on it `#a5288c`, `#7a3cb0`, `#2f9ad8`, lamp `#f2b807`. The title is `#e9e6e1`.

The film on the laptop is loud, so that it lights the desk. Each world has one ground colour that no neighbour has, words nearly white (`#fff6e6`, `#fdfdfb`) with a side in the world's light. The four door colours are the light lines of the whole film; take two warm, one nearly white, one that is the opposite of the ground, as `#ffb43a`, `#ff5a2c`, `#fff1dc`, `#b7a6ff`.

## Type

All in `fonts/`. `Reel Sans` (Geist): title 112 px of 1080, 700 and 500, tracking -0.041; second line 36 px, 600. `Reel Round` (Poppins 600): the solid words, the small labels. `Reel Heavy` (Archivo Black): the label, the names, the logo's name. `Reel Mono` (Geist Mono): the editor.

They hold Latin letters. `Reel Round` has no letters beyond Western Europe: for others put a round, heavy font under an open licence in the Project and load it as `Reel Round` in every Scene.

## Layout

9:16: the title at 318 to 430 of 1920, x 90 to 890, the second line at 456 to 512, the laptop's screen from about 610 to 1250, its keys below. The film fills 100% of the laptop's width there; that is why its words are 40 to 50% of it wide.

1:1 and 16:9 work without a change but the canvas tag: the same room, 0.86 as large, cut above and below, with more wall at the sides. In 16:9 the laptop takes half of the width, so the small texts in the editor are only texture there. 9:16 is the one to choose when there is a choice.

## Motion

- **The hand**: all of the room drifts as if a phone were held, up to 100 px over the film, never still.
- **The build**: 9 arrows until the key is pressed at 1.3, then 11, 17, 25, 40, 57, 72. Each has a job: it carries a clip from the library in 0.28, lands it past its place and back, and comes again to slide, trim or lift it. The viewer gets a new picture every 0.3 to 0.6, in 2 to 4 pieces. The last 0.55: the film runs backwards, all arrows meet.
- **It takes over**: in one Frame the picture jumps from the viewer to the whole screen, out of a burst of lines, the product from 0.55 to 1 in 0.2. The eye of the camera closes to 0.7 and opens again over 0.35.
- **Doors**: a light line in the door's shape grows ahead of the cut, then the world comes through the shape. Never a plain cut.
- **Words** come solid, turned by half a radian, and are straight after 0.2.
- **World 3 to 4**: the picture breaks into tiles that turn over from the middle, 0.05 apart.
- **The shelf** goes on with a step every 0.35; each step opens the world behind it, back to the first.
- **Blur**: fast passages are drawn 3 or 4 times in one Frame. `FAST` in `motion.js` has them.

## While it plays

In the app, playing draws a lighter picture: 0.6 of the size, at most 2 drawings in a blur. A still, a stop and the Export are always the full one. The Scene knows by the time it is asked for: playing falls between two Frames. A Strip at a speed other than 0.5, 1, 1.5, 2 and so on also falls between them: Export such a film at another size than the design's, or keep to those speeds.

## Pace

26.8 as it comes: build 10.5, out of the screen 5.5, four worlds 5.3, shelf and logo 5.5. In `film.js`:

| Length | `build` | `hold` | |
|---|---|---|---|
| 15 | 3.6 | -0.7 | `parts: null`, `shelf: null` |
| 20 | 6 | 0.2 | `shelf: null` |
| 26.8 | 10.5 | 0 | |
| 30 | 12.7 | 1 | |

The logo needs 1 to be read. Do not change the length of a Scene in any other way: `motion.seconds` works it out.

**Sound.** The film needs it, and none comes with it. `window.EVENTS` has the beats. The ones that matter: the key at 1.3; ticks while the Crew works, more and more of them; a rise over the last 0.7 of the build; the big hit as the film takes over (start of Scene 2), a second one into world 3 (Scene 3 at 3.12), the last one on the logo (Scene 4 at 3.3). A whoosh for each door. Music with a drop puts its drop on the first big hit.

## The user's own film

The user has a video and wants only the room, the build and then their film on the screen. Copy the video to the Project folder and add to `film.js`:

```js
video: { src: 'film.mp4', from: 0, seconds: 14 }, // which part of it
```

Two Scenes are enough. In `scene-1.html` and a copy of it, `scene-2.html`, add `<script src="/kc-video.js"></script>` before the other scripts. In `scene-2.html` write `'video'` for each `'build'`. The build then shows pieces of their film: in the viewer, on the clips, in the library. `title`, `second`, `name`, `build`, `tone` and `doors` still count; leave the rest of `film.js` as it is, it is not drawn. A wide film fills the laptop's screen, a tall one stands in its middle over a soft copy of itself.

**Their sound does not come along by itself**: `kcVideo` gives pictures only. Take it out of the video and put it in `project.json`, or their film is silent:

```
ffmpeg -i film.mp4 -vn -c:a aac film-sound.m4a
```

```json
"audio": [{ "file": "film-sound.m4a", "start": 6, "from": 0, "to": 14, "volume": 1 }]
```

`start` is `build`, `from` is the video's `from`, `to` is `from` + `seconds`. When you change one of them in `film.js`, change it here too.

## Changed by hand

In the Timeline the user can change title, second line, the four words, the names on the shelf and the logo's name: text, colour, place, size, time. The title is one for the whole film: a change in Scene 1 holds everywhere. A changed word also shows in the build. This works while the Scenes keep their file names; with other names say so in `film.js`: `files: { build: 'a.html', open: 'b.html', worlds: 'c.html', end: 'd.html' }`.

## Avoid

- Changing the camera, the times or the order of the worlds. Change what is in them.
- Two neighbouring worlds with the same ground colour.
- A title of two lines, or one that says what the picture shows.
- A thing on the shelf that they do not sell.
- A door of thin lines: the next world comes through its middle, so it needs a full body.
- Pale worlds: the laptop is the only light in the room.
- KAPE, the cat or KapeCut's mark in somebody else's film.

## The examples

- `examples/film.js`: every value, filled in for a film about KapeCut. It is the file you copy.
- `examples/scene-1.html`: the room, the key, the Crew builds the film.
- `examples/scene-2.html`: out of the screen, the storm, the hill, the machine, the four doors.
- `examples/scene-3.html`: four worlds and four words.
- `examples/scene-4.html`: the shelf, the doors meet in the dark, the logo.
