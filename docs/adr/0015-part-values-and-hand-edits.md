# 0015 A Part's values are given once, and hand edits lie over them

Extends ADR 0009. There the list said what a Scene draws and the Agent kept the two in step. For a Part that can be edited by
hand, one list has to drive both, and what the user changes has to survive the Agent's next save.

**Two files, two owners.** The Agent writes the Scene, with its own values. Only KapeCut writes `edits.json`, beside
`project.json`, and it holds only what the user changed:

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

**Points over time** (#106) need no new format. A value may be `{ "points": [[t, value, ease], ...] }` in place of a number, with
`t` in seconds from the Part's own `from`, so that points move with it. The helper works out the number for each Frame, and as the
drawing gets its values per Frame, no Scene changes. A KapeCut from before that skips the value by name and keeps the rest.
`turn` and `opacity` join the table then, and only Scenes that give and draw them can be changed there.

**Older films** stay as they are: a Scene without the helper plays and checks as before, and an `id` in a list it writes itself
is not read, as nothing would follow it. The Editable Parts prompt (#104) has an Agent rewrite them, those without Parts in the same
go: one prompt is enough. The older Parts prompt stays for who wants clips on the Timeline and no line of the drawing touched.

"The same picture" is proven, not looked at: `check-scenes.mjs --same-as=<copy>` draws every Frame of both films and compares all
pixels. It draws them without the graphics card: with it, an untouched Scene came out a colour level apart from one page to the
next in 62 of 75 Frames, so no real difference could be told from noise. The same run changes each value of each Part and looks
whether the picture follows, as a value the drawing never reads is a control that does nothing.

**Not solved here:** a beat in `window.EVENTS` does not move with a Part. And when the user asks the Agent to change a value they
set by hand, the Agent changes the Scene and has to say that the edit still covers it.

Considered: the Agent writing the edits' file too (both would write one file, and a save would lose a drag); edits in `project.json`
(the Agent's file); objects whose values change in place (a `const x = title.x` at the top would go stale only during a drag, the
hardest kind of mistake to see); the helper moving and scaling what a Part draws by itself (it cannot change words, colour or
times, and applies twice when the drawing also reads `x`).
