# 0013 Strips: a Scene can play a part of itself, at its own speed

The user cuts the film by hand; the Agent writes the Scenes. So a cut must not touch a Scene's code. An entry of `scenes`
in project.json is a **Strip**: one place of a Scene in the film, saying which part plays there and how fast.

```json
"scenes": [
  "scene-1.html",
  { "file": "scene-2.html", "from": 0.4, "to": 2.1, "speed": 1.5 },
  { "file": "scene-2.html", "hold": 2.1, "length": 1 },
  { "file": "scene-3.html", "off": true, "join": { "kind": "fade", "length": 0.4 } }
]
```

- `from`, `to`: Scene time. Without `to` the Strip follows its Scene's `TOTAL`, so a Scene that gets longer is longer in the
  film. `speed`: 0.25 to 4. `hold` shows one moment for `length` seconds and takes no `from`, `to` or `speed`. `off`: no
  time in the film, kept in the list.
- A plain name still plays the whole Scene, and a film nobody cut keeps its file and its Frames. When the app writes, an
  entry that says nothing more than its file (`from` 0, `speed` 1, `off` false count as nothing) goes back to a plain name.
  Any other entry is written back exactly as it was.
- A bad entry is refused by number, file and field. A field KapeCut does not know is refused too: a typo such as `spede`
  would otherwise play the wrong film without a word. An older KapeCut refuses every film with an object in `scenes`.
  Only after its own AI wrote does KapeCut take such a field out (`src/main/film/mend.ts`), as that user cannot; a sound in it
  goes to `audio`. What it cannot put right by itself it asks the AI to.
- `join`: how the Strip comes in from the one before it, over `length` seconds: `fade`, `dip` (with a `color`, black left out),
  `push` or `wipe` (with a `side`, the right left out). See Joins below. A new kind is added to `JOINS` with the code that draws it. The newer ones, `color` and
  `effects` are in ADR 0032.

**One place knows which moment a Frame shows: `sceneLayout`** (`src/renderer/viewer/scene-layout.ts`). It takes the entries
with the lengths the Scenes report and answers for the Stage, the Export, Notes, Parts, beats and thumbnails. The rules for
one Strip are in `skills/kapecut/strips.mjs`, plain JS without imports, because the final check runs them with Node alone
(as ADR 0009 and 0012). Nothing else computes a Scene time.

**Frames.**

- A Strip has a whole number of Frames: its seconds in the film, rounded up, one at least. Only a plain entry of a Scene of
  no length has none, as before.
- Frame `f` of a Strip shows `from + f / fps * speed`. That is always before `to`, and never `TOTAL` itself. A `hold` at or
  past the end holds the Scene's last Frame.
- The value depends on the Frame's number inside its Strip only, not on where the Strip starts, so Stage and Export ask a
  Scene for the very same number. While playing, a time between two Frames is asked for as it is, but never past the end; a Scene that is
  drawn ahead (ADR 0025) shows whole Frames.
- The Export lays the film out again from the lengths its own pages report.

**Joins (#107).** A join lies around its cut, `length` rounded up to Frames, half on each side and the odd one after the cut, so
the film keeps its length and no Note, Part, sound or cut moves. It takes at most half of each Strip: two joins never meet, and a
short Strip is still seen by itself. The entry keeps the length that was asked for, so a join that a trim made shorter gets it
back. During a join each Strip plays on past its end, at its own speed, into what was trimmed off; where its Scene has no more,
the first or last Frame holds. There is none at the start of the film, or beside a Scene that did not open.

- `sceneLayout.mixAt(t)` says which two moments a Frame shows and how far the join is; `locate(t)` still names one Strip, the one
  whose side of the cut it is, and everything that is about one Scene goes by that. `skills/kapecut/joins.mjs` turns the two
  pictures into one. The Stage, the Export and the final check's stills all draw with it.
- **One page may have to give both moments** (a split Scene joined to itself). So the two are drawn one after the other, and each
  is copied onto the join's own canvas in the task that drew it, as a WebGL canvas is empty later (ADR 0001). A dip draws one Scene
  only. On the Stage that canvas lies over the pages. One join is drawn at a time: a time asked for meanwhile comes next, the newest only.
- **Too much for the computer.** The Stage counts the Frames of a join it showed while playing. Under 70% it says so, once for the
  two Scenes, unless pictures drawn ahead are still coming (ADR 0025). The Export waits for every draw, so it is right however long that takes.
- **An edit in the app keeps a join while it is still between the same two Scenes.** Taking either of them out, or putting another
  between them, takes the join along; half of a split Scene is still that Scene. Moving a Scene keeps its whole entry, join and all.

**A page is opened once**, however many Strips its Scene has, in the viewer and in the Export. A Scene that is only off is
opened in the viewer (its picture, turning it on at once) and not in the Export, so a broken one does not stop it.

**A Scene that got shorter than its Strip still opens.** The Strip ends where the Scene ends; when its `from` is past the
end, it keeps one Frame, the Scene's last. The Timeline and the Scenes grid say so, the entry stays as written, and the
final check warns. Not a failure: the film plays, and the Scene may get its length back.

**Notes keep `scene` and `sceneTime`** (ADR 0003), so nothing is written when the film is cut. A Note is on the first Strip
that shows its moment. When none does, it waits at the nearest Frame of its Scene and says "this moment is cut out"; when
the Scene is off it has no place and says so. On a hold its Mark shows on every Frame of the hold. For a span over a cut, the
Strips of a split Scene count as one Scene, and one that is off is nobody's neighbour.

**Parts and beats** show once in every Strip that shows them, cut to what it shows; on a hold a Part is on for all of it, and
a beat is not. A Part a Strip comes in the middle of has a clip there, but no dot in the moves Lane: it does not start there.

**A Template saved from a film** (ADR 0011) takes the whole Scenes, each once: how a film is cut is not part of its look.

Considered for joins: Strips that overlap in the film, so it gets shorter by each join (every sound, marker and Note after it
would move); a list of joins beside `scenes` (two lists to keep in one order).

Considered: a separate file for the cuts (two lists to keep in one order, and the Agent already reads this one); an id per
Strip (nothing needs one yet: the app names a Strip by place and file, and main checks both before it writes); a cut written into
the Scene's code (the user's work would be lost in the next save).
