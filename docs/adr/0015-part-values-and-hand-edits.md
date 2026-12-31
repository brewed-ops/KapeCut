# 0015 A Part's values are given once, and hand edits lie over them

Extends ADR 0009. There the list said what a Scene draws and the Agent kept the two in step. For a Part that can be edited by
hand, one list has to drive both, and what the user changes has to survive the Agent's next save.

**Two files, two owners.** The Agent writes the Scene, with its own values. KapeCut writes `edits.json`, beside
`project.json`, and it holds only what the user changed (one script changes a value there for the user, see below):

```json
{
  "version": 1,
  "scenes": {
    "scene-1.html": { "title": { "text": "Fresh bread", "from": 0.4, "x": 120 }, "bar": { "color": "#3f6f8f" } }
  }
}
```

By Scene file (its path from the Project folder, no `./`), then Part `id`, then value. Putting a value back is taking it out.

| Value | What it may be |
|---|---|
| `from`, `to` | Scene time, 0 to 3600, in order and starting inside the Scene |
| `x`, `y` / `w`, `h` | Design size pixels, -20000 to 20000 / 1 to 20000, some of the box in the picture |
| `size` | the size of the words in Design size pixels, 1 to 20000 |
| `text` | plain text, up to 500 characters; a new line is the only control character |
| `color` | hex, three or six digits |
| `turn` | degrees clockwise about the middle of its box, -3600 to 3600 |
| `opacity` | how much of it is seen, 0 to 1 |
| `ease` | `spring`, `pop`, `settle`, `calm` |

**The helper**, `skills/kapecut/kc-parts.js`. A Scene gives it the list and the drawing, and gets its `renderAt`:

```js
window.TOTAL = 3
window.renderAt = kcParts(
  [{ id: 'title', lane: 'type', text: 'Hello', from: 0.2, to: 2.9, x: 100, y: 800, w: 880, h: 160, size: 130, color: '#fff', ease: 'pop' }],
  (t, { title }) => { /* draws with title.text, title.x, title.enter(0.5) ... */ },
)
```

- The drawing gets the values as an argument, for each Frame. So no copy of them made at page load can go stale, new values need
  no new page, and `renderAt` stays a pure function of the time and the values.
- `window.PARTS` is made from the same values: `x, y, w, h` is the `box`, the words are the label. Setting it by hand throws.
- `on`, `enter(s)` and `leave(s)` say if a Part is there and how far in it is, from its own times and easing, so a Part that was
  moved or cut shorter comes and goes at its new times with no more code. The curves are the ones the Motion panel draws.
- A list, not an object by id: in an object the second of two equal ids is lost without a word.
- What else a Part is given goes to the drawing as it is, and cannot be edited. **Only a value the Scene gives can be changed**:
  one it does not give is one its drawing does not read.

**How a page gets its edits**, in this order:

| Where | From |
|---|---|
| Stage, thumbnails, Note pictures, Export at any `?scale=` | `top.kapecutEdits(href)`: what the KapeCut page holds, unsaved drag included. No page reads the file itself, so all agree |
| The final check, and its stills | the same function, put in the page by `check-scenes.mjs`, which reads the file with Node |
| A Template being saved, and a page opened alone | the page reads `edits.json` itself, in the nearest folder up that has a `project.json` |

A browser lets a `file://` page read files only with `--allow-file-access-from-files`, as the still check in SKILL.md has. Opened
with a double click it cannot: it then draws the Scene's own values and **says under the picture** that hand edits may be missing.
A second file, a script with the same values, would load there, but be a copy that goes stale whenever `edits.json` is
changed another way, and then it is wrong without a word.

**The helper lies in the Project**, as a page alone needs it, and in each Template. Inside KapeCut every `kc-parts.js` under
`/project/` is KapeCut's own copy, so an old film gets new abilities, and the final check runs its own copy too. It fails a
Scene whose file is missing and warns about one that differs.

**`edits.json` is untrusted**, as a Project can come from anyone:

- It is only ever parsed as JSON, up to 1 MB. The words reach a canvas as text. Nothing in it is run or read as markup.
- A bad value, a value of an unknown name, or one the Part has not, is skipped and named; the rest of that Part's values
  count. `from` and `to` go back together, and so do `x, y, w, h`.
- Another `version`, broken JSON: nothing is taken from it, and that is said. **Whoever writes the file must refuse to write over
  one like that**, keep every Scene, Part and value it does not know, and take out only what the user put back.
- An edit whose Part or Scene is gone stays in the file and is named, in the Library's line and by the final check: the Agent
  may bring that id back.

None of these fails the final check, as the Agent may not touch the file. A Part without an id, or with one that is taken, does,
but only in a Scene that uses the helper. It still plays and shows as a clip, only not one to edit; the first Part with an id has it.

**How KapeCut writes it** (#102). `saveHandEdit` in `src/main/project-files.ts` is the one way in: values by Scene file and
Part `id`, null for one that is put back. It checks each by the helper's own rules, changes only those in the file as it is on
disk, writes it whole and gives Undo one step. It shares the queue and the list of `project.json`'s edits, so undo takes them in
the order they were made, and one step may span both files (a sound and a Part nudged together).

- With no edits left the file stays, with an empty `scenes`: KapeCut never deletes it.
- A value set by hand to what the Scene itself gives is taken out: it changes nothing, and would hide the Agent's next one.
- The page shows a drag through `preview`, over the saved values, and reads the file again after its last write.

**Times by hand.** A drag is in film time and saved in Scene time, by the cut and speed of the Strip it is made in
(`clock` in scene-layout.ts, `part-times.ts`). An end goes no further than that Strip shows. A whole Part may run out past
the end of its Scene and keeps its length there, so it comes back whole; it never starts before its Scene. A saved time is cut
down to a millionth of a second and never up, or a Part would come a Frame late. On a hold no time passes, so nothing moves there.

**On the Stage and in the panel** (#103). Both save through the same `hand` as the Timeline. A drag or a held key is one step.
A Part has a frame only where its Scene gives a `box`, and a control only for a value it gives.

Whether words fit is **looked at, not worked out**: only the drawing knows its font, its line breaks and where it puts them. So
the Scene draws the Frame with and without the words, and what differs outside the box, more than the Scene's own words did, is
past it (`stage/spill.ts`). It is looked up a moment after a change, only for a picked Part that has hand edits.

**Points over time** (#106). `x`, `y`, `w`, `h`, `size`, `turn` and `opacity` may be `{ "points": [[t, value, ease], ...] }` in place of a
number: 1 to 200, in order of time, `t` in seconds from the Part's own `from`. The helper works out the number for each Frame
(`valuesAt`), and as the drawing gets its values per Frame, no Scene changes. A KapeCut from before that skips the value by name and
keeps the rest.

- Before the first point and after the last the value stays. `ease` is how a point is got to from the one before: `even` (also when it is
  left out), `smooth`, or one of a Part's own. A curve that shoots past never takes a value past what it may be.
- `turn` and `opacity` can be changed only where the Scene gives them, as a number in that range. A Scene that already had one of another
  kind keeps it to itself. Every Scene without points draws what it drew.
- A box may start or end outside the picture when it has points, so that a Part can fly in. The `box` in `window.PARTS` is then all it goes
  over; whoever needs where it is now asks `kcParts.live.at(id, t)` or `valuesAt`.
- **Moved, a Part takes its points along. Trimmed at the start, the points stay on their moment**: the same edit takes the difference off their
  times. One before the start or after the end is kept and comes back when that end is pulled out. This is done where the user drags; when
  the Agent changes `from`, the path goes with it.
- A Strip that is cut, split or sped up shows the path of its own moments, and a hold stands still on it: points are in Scene time.
- **A number set by hand on a value with points is for the moment at the playhead**: a drag on the Stage, a corner, an arrow key or a typed number
  moves the point there or puts a new one. One without points it changes for the whole Part. Place (`x`, `y`) and size (`w`, `h`, `size`)
  each get their points together, so a dot on the Timeline is all that the Part has at that time. `part-edits.ts` is the one place that
  does this. Off the Part, the change is refused and that is said.
- The last point taken out leaves its value as a plain number.
- Undo and "Put mine back" take the points of a value as one value: half of ours between half of someone else's would be a path nobody made.
- The path on the Stage is page furniture over the picture, in no canvas, so in no still, thumbnail, Note picture or Export.

**Older films** stay as they are: a Scene without the helper plays and checks as before, and an `id` in a list it writes itself
is not read, as nothing would follow it. The Editable Parts prompt (#104) has an Agent rewrite them, those without Parts in the same
go: one prompt is enough. The older Parts prompt stays for who wants clips on the Timeline and no line of the drawing touched.

"The same picture" is proven, not looked at: `check-scenes.mjs --same-as=<copy>` draws every Frame of both films and compares all
pixels. It draws them without the graphics card: with it, an untouched Scene came out a colour level apart from one page to the
next in 62 of 75 Frames, so no real difference could be told from noise. The same run changes each value of each Part and looks
whether the picture follows, as a value the drawing never reads is a control that does nothing.

**A hand edit wins, unless the user asks for the change** (#105). Then it really changes, whoever they ask.

- For a Part the Agent runs `skills/kapecut/change-hand-edit.mjs`: it sets or takes out exactly one value that is in `edits.json`
  already, checks it by the helper's rules and writes the file whole. A value that is not there is the Agent's own and
  changes in the Scene. The script refuses what it cannot read, as KapeCut does.
- KapeCut takes that as any save from outside, and Undo has it as "Change by your AI".
- For a Strip, a sound or a marker the Agent changes `project.json`, which it writes anyway. There one save can also lose hand
  edits unseen: most often the Agent writes back a version it read before the user's last edit.

**Every save from outside is compared** (`src/main/hand-wins.ts`), of both files. KapeCut keeps the film twice: with the hand edits
and without them. The difference is what the user did; what of it the new file does not have is lost. It looks at every
field by its name, so a new field of a Strip or a sound needs no line there.

- The app cannot know whether the user asked for it. So one line over the Lanes says what is not as they set it, blames
  nobody, and has two answers: "Put mine back" and "Keep it". It is one line however much was lost, and stays until it is
  answered or an undo makes it untrue. Kept, it is a hand edit no more, and is not brought up again.
- Putting back is one step for Undo over both files. It sets only the values that were lost and keeps all else that was saved, also in
  the same entry; where the two do not go together (a cut and a hold), the user's whole entry comes back.
- The film without hand edits is not on disk, so when a Project opens it is worked out: a Strip's settings, a sound's cut and fades,
  every marker and all of `edits.json` count as the user's. A sound's place and volume and the order of the Scenes count only
  once they were changed in KapeCut since then, as the Agent sets those too. What was saved while KapeCut was closed is not compared.
- What is said once for the whole film (its name, where it is posted, Sound follows, the captions with each thing about them) counts the same way, value by value.
- KapeCut notes what the user put in themselves and which of those values they set (`.kapecut/film/by-hand.json`), so this holds when the Project is opened again: on disk a clip of
  theirs looks like a Scene of the AI's. "Keep it" takes it off that note.
- A Run notes the settings of the Scenes the AI wrote (`.kapecut/film/by-ai.json`). One that is still as it is there is not the user's. Any
  other value is: a missing or old note makes KapeCut ask once too often, never lose a hand edit.

**Not solved here:** a beat in `window.EVENTS` does not move with a Part.

Considered: the Agent writing the edits' file freely (both would write one file, and a save would lose a drag; the script is a few
milliseconds wide and touches one value); a list of hand edits in `project.json` (the Agent would lose it with the rest); edits in `project.json`
(the Agent's file); objects whose values change in place (a `const x = title.x` at the top would go stale only during a drag, the
hardest kind of mistake to see); the helper moving and scaling what a Part draws by itself (it cannot change words, colour or
times, and applies twice when the drawing also reads `x`).
