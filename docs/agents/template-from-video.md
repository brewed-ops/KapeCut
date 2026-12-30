# Make a Template from a video

For the Agent that adds a Template (ADR 0011) to `skills/templates/` from a video the owner picked. It stays in this
repo: users never get these steps or tools.

You take the **look and the motion**, nothing else: no logo, person, footage, sound or words from the source, and
nowhere its title, its maker or its brand (not in a file, a commit or a comment). Write your own words for the examples.

The **source stays outside the repo**, and so does every picture made from it. Work in a new temp folder: `$work` below.
The tools refuse to write inside any git repository, and the checker fails a folder with a stray video or still in it.

Every time and size you write down comes from `measure` or from a numbered still. A number you guessed is not done.

## 1. Look at the whole video

```sh
work=$(mktemp -d)
npm run template:video -- stills <video> $work/all
npm run template:video -- measure <video> > $work/measure.txt
```

Open every sheet (`sheet-01.png`, ...): about 10 stills a second, each with its Frame and time. Then read `measure.txt`:

- **Cuts**: a Frame that replaces most of what was on the picture, or the middle of a fade from one picture to the next. A
  word swapped for another in one Frame counts too.
- **Moves**: from which Frame, how long, by how much, on which curve, and where. `long` is the whole curve. An ease-out
  looks finished well before its end, so counting Frames by eye gives a shorter time than the code needs.
- **Camera**: what it does in each Scene.
- **Sounds that start**, and the cut or move each one falls on. Music that never gets quiet hides some: listen too.

Done when you have a list of its Scenes: from and to, and one line of what happens in each.

The app measures the video a user follows with the same code, `src/main/study/`.

## 2. Read each move

For every move, take every Frame of it, with a few before and after:

```sh
npm run template:video -- stills <video> $work/move-3 --from=2.2 --to=3.1
```

`measure` cannot tell two things apart when they touch. It then says "not clear" or gives a curve that does not fit the
stills. Look at one thing alone, with a box close around it that holds nothing else, in the video's pixels:

```sh
npm run template:video -- measure <video> --box=118,320,400,90
```

- `out-2` to `out-5` slow down (`1 - (1 - x) ** n`), `in-` speeds up, `in-out-` does both, `back` shoots past its place
  once. "New picture in only 8 of 15 Frames" means it is drawn in steps: keep the steps, they are the look.
- A bounce, a spring that swings more than once, or a path that bends has no plain curve: `--json` has `progress`, how far
  it is in each Frame. Rebuild from that.
- **Camera** gives pan, tilt, zoom, turn and shake over a photo or footage, with size and curve. A pan and a tilt are the
  camera's way: the picture goes the other. "Cannot be told" means what it says: on two stills, compare the distance between
  the same two points.
- A very slow change (a fade of 3 s, a slow light) can be missed: compare a still from the start of the Scene with its last.

Done when each move has: what moves, from where, start, length, curve, what comes with it (fade, turn, blur), and how far
apart the things that follow each other start.

## 3. Read the look

From stills at rest, and the colours `measure` gives per Scene:

- **Colours**: each hex and its use. Video changes a colour by a few levels, so round to the colour that was meant.
- **Type**: the kind of face, weight, size and line height as parts of the short side `S`, letter spacing, case, longest line.
- **Layout**: margins, where the eye goes, how much stays empty, what lies over what.
- **Pace**: length of each Scene, when all of it is in place, how long it holds, cuts on sounds or beside them.

**Font**: find an open one that looks alike; never take the source's own. It ships only when the checker agrees: a
`.woff2` in `fonts/`, whose own data names an open licence (SIL OFL 1.1 or Apache 2.0) and does not forbid passing it on,
with the full licence text beside it (`OFL-<family>.txt`). Get it from its maker's own repository. When the licence
reserves the font's name, ship the maker's own file, not one you cut down.

## 4. Build the folder

`skills/templates/<id>/`, as ADR 0011 lists it. Read `src/e2e/fixtures/templates/stand-in/` for the shape, not for the look.

1. `kc-parts.js`: copy it from `skills/kapecut/`, unchanged. If Wispy is in it, copy `resources/wispy/wispy.js` in too: that file is the one source, its top says how it is used, and after a change there `npm run wispy:copy` puts it into every Template that has a copy (then make their clips again). A unit test compares both files with their source. Wispy's art is not under the MIT License: say so in `style.md`. A Template with someone who talks is shown with KAPE, the pixel character: copy `kape.js` and only the pictures it uses from `skills/templates/rule-by-rule/`, draw it at whole pixels, and say in `style.md` how the user's own video takes its place. The same goes for KAPE's art and the License.
2. `motion.js`: the measured moves, one function each, `move(g, t, part)`. Words, place, size, colour, start, end and easing come
   from `part` (ADR 0011), never from a number of its own: sizes inside a move are parts of `part.size`, `part.w` or `part.h`.
   Give the measured curve one of the four `ease` names, the closest, and use `part.enter(s)` for the other three. Where a
   move goes back out, use `part.leave(s)`; draw nothing while `part.on` is false.
3. `examples/`: 3 to 6 Scenes that together show every move and layout, each made with `kcParts` (SKILL.md, Parts). Only the
   `<canvas>` tag holds the size. Everything else is worked out from `W`, `H` and `S`, as the Agent changes that tag for
   another format, and so does the checker. Give the clip the source's pace.
4. `style.md`: the guide, with the headings Colours, Type, Layout, Motion, Pace and Avoid. **Numbers, not adjectives**:
   "words rise 0.05 S in 0.5 s, `1 - (1 - x) ** 4`, 0.1 s apart", never "smooth and lively". Then a line per example.
5. `project.json`, in the first format of the card. `template.json`: claim only formats you looked at.

A picture an example needs is one you drew. Huge words cropped by the edge on purpose are a `layout` Part: the checker
fails a `type` Part that is cut off.

## 5. Check

```sh
npm run template:check -- skills/templates/<id> [still at, seconds]
```

It says `READY`, or one `FAIL <file>: <why>` per problem. Fix each at its cause and run it again. When nothing is wrong it
makes `clip.mp4` and `still.jpg` from the examples, so run it after the last edit of any file. Then open the stills it
names, in every format: it finds cut off words, not an ugly picture.

Last it plays the Template in the app and fails a Scene under 28 of 30 pictures a second (`npm run measure:play -- <folder>` alone). Run nothing heavy beside it.

Then try the hand edits: put an `edits.json` in a copy of the folder that changes the words, place, size, colour, start and easing of
every Part, run `check-scenes.mjs` on it, and look at the stills. Each change must show, and nothing else may move.

## 6. Compare

```sh
npm run template:video -- compare <video> skills/templates/<id>/clip.mp4 $work/compare --at=0.5,1.2,3:2.6
```

`3:2.6` puts second 3 of the source beside second 2.6 of yours. Give at least one moment in the middle of every move and
one at rest in every Scene. Open each `side-by-side-*.png`, and fill in `differences.md` there: it lists what the numbers
say, and you add what you see for each moment. Fix every difference you did not mean, check and compare again.

Done when `differences.md` holds only differences you can defend: other words, another font, something left out on purpose.

## 7. Hand over

Show the owner the clip, the pictures side by side and the differences left. They approve it by eye, watching it play
beside its source; nothing is merged before that. Then delete `$work`. In the report name neither the source nor its maker.
