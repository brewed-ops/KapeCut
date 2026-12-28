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
- **`join` is accepted and kept, not drawn yet** (#107 draws it). Only `fade` is known; a new kind is added to `JOINS` with
  the code that draws it. Until then the Timeline and the Agent's instructions never say that it fades.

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
  Scene for the very same number. While playing, a time between two Frames is asked for as it is, but never past the end.
- The Export lays the film out again from the lengths its own pages report.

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

Considered: a separate file for the cuts (two lists to keep in one order, and the Agent already reads this one); an id per
Strip (nothing needs one yet: the app names a Strip by place and file, and main checks both before it writes); a cut written into
the Scene's code (the user's work would be lost in the next save).
