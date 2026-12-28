# 0009 A Scene declares its Parts

Beside ADR 0001, which does not change: a Scene may list what is in it, and one that does not plays as before.

```js
// Times are Scene time in seconds; box is in Design size pixels.
window.PARTS = [
  { lane: 'type', label: 'Press one key', from: 0.32, to: 1.22, box: { x: 240, y: 730, w: 1440, h: 162 }, ease: 'pop' },
  { lane: 'light', label: 'amber', from: 0, to: 1.25, color: '#f0a726' },
]
```

- Required: `lane` (`layout`, `type`, `camera`, `light`), `label`, `from`, `to`. Optional: `box`, where the Part rests;
  `ease` (`spring`, `pop`, `settle`, `calm`), how it comes in; `color`, a hex colour, for the Light swatches.
- KapeCut reads the list once each time the Scene opens, after `window.ready` and the first Frame, and keeps a copy. It
  never draws anything from it into the Scene or the Export.

**The list says what the Scene does; it does not drive it.** `renderAt` stays the only source of pixels, so a list that is
wrong makes a wrong clip, never a wrong Frame. The Agent keeps the two in step.

A Scene whose Parts can be edited by hand does not write the list: `kcParts` makes it from the values it draws with, and each Part
has an `id` (ADR 0015).

**The list is untrusted**, as a Scene can come from anyone:

- One bad field makes a bad Part: it is skipped whole, so no panel has to handle half a Part. The rest stay.
- Times are held inside the Scene and a box inside the picture. A Part or box with nothing left inside is bad.
- A label is one line of plain text, without control or text-direction characters, cut at 60 characters.
- The first 200 Parts of a Scene are read.
- Nothing the list holds, or throws when read, is a Scene error.

**One reader, in the skill's folder.** `skills/kapecut/read-parts.mjs` holds these rules. The app bundles it
(`src/renderer/viewer/parts.ts`), and the final check runs the same file inside the Scene's page, so what the check
refuses is exactly what KapeCut skips. It is plain JS without imports because the final check runs on the user's
machine with Node alone.

**A bad Part fails the final check**, though the Scene plays: a clip that is missing without a word is a fault nobody
finds. The check names the Part by number and label, and the reason. Its fallback without Playwright does not read Parts.

`window.EVENTS` (ADR 0001) is as untrusted and read the same way (`src/renderer/viewer/events.ts`, #73): a bad beat, or one
outside its Scene, is skipped, and the first 200 are read. The final check does not name a bad beat.

Considered: finding Parts by watching what a Scene draws (a canvas has only pixels, and a guess would be wrong without
saying so); a list in `project.json` (away from the code it describes, and two files to save for one change); a copy of the
rules in the checker (the two would drift).
