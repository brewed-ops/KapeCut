# Editor layout (the agent editor, #65)

Replaces the layout approved on 2026-11-22 and the grid, left column and header of
[claude-connect.md](claude-connect.md). The reference is the prototype on branch `prototype/agent-editor`: open its
`editor.html` and switch Film between 16:9 and 9:16. It is throwaway code: copy the feel and the numbers, not the code.
Its numbers are at a 1440 x 900 screen, where its own 38 px strip at the foot leaves the window 862 px.

Both windows and the small ones are built (#68, #70). A panel with nothing to show takes no room. While the film has no Parts, Code (#71)
has the height of the Stage, in the tall window Motion's column is gone, and Notes has its whole column.
Before a Project is open the Stage is alone and says what to do first.

The film's size picks the window by itself: 9:16 (any film taller than wide) gets the tall one, 16:9 and 1:1
the wide one. A new size in project.json reloads the page into the other window at the same Project time.

## Both windows

- Header, 40 px: logo, the File, Edit, Scene, Sound and Crew menus, Project name. On the right the Crew dock (eight
  dots) with its status, then Export in amber.
- Panels sit 5 px apart, 8 px from the window's edge: thin `--frame` line, 6 px corners, a 26 px title row with a small
  mono title. No three-dot title bar.
- **Library** column, 154 px: Library tiles, 4 across (a tile that shows a name is two wide), then the Scenes grid. The
  current Scene has a `--text` outline, a broken one a dashed amber frame.
- **Templates** (#83) is a tab beside the Library: the Style's name, search and kinds, the wall two tiles across, and the picked one
  with its button at the foot. In front it takes the room the Library leaves to the Scenes; under 760 px high it takes the Scenes' too.
- **Effects** (ADR 0032) is the third tab there, on a second row of names: Transitions, Effects and Colour, a search, the tiles two across, and what is on the
  picked cut or Scene with its sliders at the foot. In front it takes the Scenes' room. The tiles are pictures of the user's own film and move while the pointer or
  the focus is in the tab; with Reduce motion they stand still.
- **Stage**: the title row names what is on screen now (Scene and last two Parts, the newest first, each with its Lane dot). The picture is
  fitted and centred.
- **Timeline**, 252 px: a 32 px row with the time, transport and Replay build, then the ruler and the Lanes in this
  order: scenes, layout, type, camera, light, moves, sound. The ruler and playhead are the only scrubber.
  Between the ruler and the Notes is a row for the markers (#95), there while the film has one; the rows then stand 2 px apart
  instead of 3, so every Lane still fits. The ruler has the range (#93): a tint with an edge outside
  each end, and a bar along its top that moves the whole; under the bar the ruler still seeks. Loop stands at the ruler's left, over the
  Lanes' names, as the title row is full in the tall window.
  An effect over the film has a block in a row of its own under the markers, there while the film has one, with a line for each that is on at the same time.
  The Part Lanes (layout, type, camera, light) show once a Scene has Parts; the Parts button beside the zoom hides them.
  Parts of one Lane that are on together get a row of it each (`timeline/part-rows.ts`, #92): one row is 18 to 24 px, each more adds 15 to 21.
  The Lane's name is at its first row and stays in view while the Lane scrolls.
- **Replay build** (#78): the button, the Crew menu or R empties the window and shows one key. Pressed, the Crew builds the finished film
  again in 7.6 s whatever its length (press 0.55 s, build 6.2 s, a rest of 0.25 s, back 0.6 s), then it plays. The long playhead line is
  gone while they work and drops down when they are done. Escape, a save, an Export or another command puts the window back as it was.
  `replay/replay.ts` says what is on screen when; `replay/replay-ui.ts` draws it.
- **Crew log** and **Notes** are two tabs of one panel (#76). It opens on Notes when the Project has some; N and P open Notes. When the AI starts the Crew log comes forward,
  unless Notes are in front: they stay, and a dot on the log's tab says that the AI works.
- **Code** is read only. **Motion** shows the easing of the current Part, the last one that came in, as a curve; the dot goes
  along it from the Part's start to its end, as a Part does not say how long its easing takes. With none given it says so.
  With one Part picked (#103) the panel is about that one and scrolls through its controls: words, place, colour, easing. There is
  a control only for a value its Scene gives, so none does nothing. The curves are then four tiles, a dot running along each.
- **A Part on the Stage** (#103): a click takes the smallest box there, a second click the one under it, and the "1 of 3" in its name
  tag does the same. One picked on the Timeline, or got at from under another, is what a drag takes, whatever lies over it.
  The arrow keys are the Part's while the Stage has the focus, which a click there gives it, and step Frames otherwise.

## Wide: 16:9 and 1:1

```
| Library | Stage                | Code     |
| Scenes  |                      |----------|
| Light   |                      | Motion   |
|--------------------------------|----------|
| Timeline                       | Crew log |
```

Columns 154 px, the rest, 312 px. Code and Motion share the height above the Timeline at 1.18 to 0.92. While a Part is picked
its controls need more room: 0.62 to 1.48. Scenes grid 3
across. The Light swatches sit at the foot of the Library column.

## Tall: 9:16

```
| Library | Parts    | Code      | Motion | Stage |
| Scenes  |----------|           | Light  |       |
|         | Crew log |           |        |       |
|------------------------------------------|       |
| Timeline                                 |       |
```

Columns 154 px, 0.9 share, 1.25 share, 224 px, then the Stage at the window's full height under the header, as wide as
its picture needs and at most 36% of the window. Parts and Crew log share their column at 1 to 1.2. **Parts** lists the
current Scene's Parts with their start times; only this window has it. Scenes grid 5 across, each tile 9:16. The Light
swatches sit under Motion.

## Sizes

- At 1440 x 900 the Timeline shows every Lane without scrolling. With more Audio files, or Lanes of several rows, it scrolls, and the ruler and
  Scene strips scroll with the Lanes: a sticky ruler would show Lanes through Light and Glass's see-through panels.
- The Library and the Scenes grid scroll when full.
- Below 1200 px wide the side panels (Parts, Code, Words, Captions, Motion, Crew log, Notes) share one column as tabs, in two rows when they do not fit in one: right of the Stage at
  the window's full height in the wide window (280 px), between the Library and the Stage in the tall one. N brings Notes
  forward.
- The smallest window is 1000 x 600. The Stage, the transport and at least three Lanes stay usable there.

## Kept from the first layout

| Choice | Pick |
|---|---|
| Where a Note is typed | **Popover at the Mark**, beside the Frame |
| Export | **Popover under the Export button**, 720p / 1080p / 1440p / 4K with pixel sizes, unsupported sizes greyed with the reason |

## Where each part goes

Every area has its own folder in `src/renderer/` for its code and its styles, so tickets do not meet in `main.ts` and
`app.css`. A style file is already imported by `app.css`; a hook is already called.

| Ticket | Place | Files |
|---|---|---|
| #69 Library tiles, Scenes grid | `#files` and `.scenes` in `.side` | `files/files-ui.ts`, `library/library.css`, `scenes/scenes-ui.ts`, `scenes/scenes.css` |
| #71 Code (built) | `#code` in `main`; once it is not hidden, Notes drops to the bottom row. `wireCode` returns `line(n)`, where a line is in the window, and `reveal(n)` | `code/code-ui.ts`, `code/code.css` |
| #72 Part Lanes, #92 their rows | `#part-lanes` between the Scenes and the sound; a row with `data-lane` gets its name at the left | `timeline/part-lanes.ts` (`partAt`: which clip a press is on; `clipBox`: where a Part's clip is), `timeline/part-rows.ts` (pure), `timeline/part-lanes.css` |
| #75 Crew dock, cursors | `#crew-dock` in the header; `#crew-layer` over the window. `crew.send(id, place)` sends a cursor | `crew/crew-ui.ts`, `crew/motion.ts` (the physics, pure), `crew/draw.ts`, `crew/crew.css`; shots: `node scripts/shot-crew.mjs` |
| #78 Replay build | `#replay` in the Timeline's title row; while one runs `main` has `data-replay` with its step. The Crew's cursors are its own through `crew.cast(...)`. The Stage is made from pictures of the finished film (#79), taken before the key shows and freed at the end: a piece per layout or type Part with a `box`, over the blurred picture, then the true Frame | `replay/replay.ts` (pure), `replay/pictures.ts`, `replay/stage.ts`, `replay/replay-ui.ts`, `replay/replay.css`; shots: `node scripts/shot-replay.mjs` (`--clip` for an mp4, `--looks` for the small window and the other themes) |
| #83 Templates tab (built) | `#templates` in `.side`, a tab beside `#files` (`data-place="library"`) | `style/templates-tab.ts`, `style/templates-tab.css`, the wall both share in `style/wall.ts`; shots: `npm run shot:style` |
| #76 Crew live, Crew log | `#crew-log`, a tab of the Notes place. `steps.ts` (pure) says which save moves whom where; `live-ui.ts` finds the places and takes a Step from any source with `take(step)`; `activity.ts` (pure) reads the Agent's own lines (#77, ADR 0010). `rows.ts` (pure) makes the rows, `log-ui.ts` draws them; `#tells` at its foot is the step at hand (ADR 0027) | `agent/telling.ts`, `agent/telling-ui.ts`, `crew/rows.ts`, `crew/log-ui.ts`, `crew/steps.ts`, `crew/activity.ts`, `crew/live-ui.ts`, `crew/crew.css`; shots: `node scripts/shot-live.mjs`, `node scripts/shot-telling.mjs` |
| #80 Style screen (built) | `#pick`, in the place of `main` | `style/style-screen.ts`, `style/style-screen.css`; shots: `npm run shot:style` |
| #84 Own look (built) | an entry in `#pick .gets` and one in `#templates .tpl-foot`, and the dialog `#own` | `style/reference-ui.ts`, `style/reference.css`; shots: `node scripts/shot-reference.mjs` |
| #70 Both grids, tabs | the direct children of `main`; `.tall` on `main` is the tall window | `panels/panels.css` (where each panel goes), `panels/tabs.ts`; shots: `npm run shot:sizes` |
| #73 What follows the current Part (built) | `#motion`, `#parts` (tall window only), `#light`, `#on-screen` in the Stage's title row; `#moves` under the Part Lanes. `wireNow` returns `set(film)` and `at(t, scene)`: the time comes from outside | `now/now-ui.ts`, `now/now.css`; `timeline/moves-lane.ts`, `timeline/moves-lane.css`; the curves are `viewer/ease.ts` |
| #94 Selection, pages not in the film | what is picked is drawn on `#strips` and `#lanes`; `#tl-around` is the drag around things; `#spare-scenes` under the Scenes grid | `timeline/selection.ts` and `timeline/film-edits.ts` (pure), `timeline/select-ui.ts` (the commands), `timeline/marquee.ts`; shots: `node scripts/shot-select.mjs` |
| #95 Markers, snapping (built) | `#marker-lane` under the ruler, `#marker-pop` for a name; `#snap` beside the zoom, `#snap-at` the line. A drag on the Timeline asks `snapping.catchAt(edges, event, { not, fits })` on each move and calls `snapping.end()` after | `timeline/markers.ts`, `timeline/markers.css`; `timeline/snap.ts` (pure), `timeline/snapping.ts`, `timeline/snapping.css`; shots: `node scripts/shot-markers.mjs` |
| #96 Trim, split, Sound follows (built) | an `.edge` at each end of a Strip in `#strips`, `#edge-at` the readout; `#sound-follows` beside Snap, an icon only as the title row is nearly full. Any drag of one time along the Timeline is `edges.start(e, edged)`: it does the Frames, catching, limits, readout and Escape. A new kind's Split and trims at the playhead go in `cuts` in `select-ui.ts` | `timeline/strip-edits.ts` (pure), `timeline/edge-drag.ts`, `timeline/trim.ts`, `timeline/trim.css`; an edit by key or click runs in `inTurn` (`menus/turn.ts`), behind an undo on its way; shots: `node scripts/shot-trim.mjs` |
| #98 Speed, hold, off (built) | `.speed` on a Strip in `#strips`: a button with its speed while it is picked, `#speed-pop` over it to type one; `#turn-on` under a picked tab that is off, and an eye on its tile in the Scenes grid. Nothing in the title row. A drag of an end does what `strip-tool.ts` says, by the letter held as it begins (F: speed): `data-tool` on the track gives every end its look and `hint` its words before the drag. Another such drag is a row in `KEYS` | `timeline/strip-edits.ts` (pure), `timeline/pace.ts`, `timeline/strip-tool.ts`, `timeline/pace.css`; the drag is in `timeline/trim.ts`; shots: `node scripts/shot-pace.mjs` |
| #103 A Part on the Stage and its controls (built) | `#part-stage` over the picture, under the Note marks and over the zone; `#words-pop` for words typed in place; `#part-controls` in `#motion`. All of it changes a Part through `hand` in `timeline/part-edits.ts` | `stage/boxes.ts` (pure: hits, moves, sizes, catches), `stage/stage-edit.ts`, `stage/words.ts`, `stage/spill.ts` (words that go past their box), `stage/stage-edit.css`; `now/part-controls.ts`, `now/part-controls.css`; shots: `node scripts/shot-stage.mjs` |
| #107 Joins (built) | `#joins`, a layer over `#strips`: a band over the cut, its bar at the foot picks it, the bar's ends drag; a cut without one has a small handle there while the pointer is over the Scenes. `#join-pop` says which kind. `#stage-join` is the canvas over the pages | `timeline/join-ui.ts`, `timeline/join-rows.ts`, `timeline/join.css`; drawn by `viewer/joins.ts` with `skills/kapecut/joins.mjs`; shots: `node scripts/shot-joins.mjs` |
| #99 A sound's cut and fades (built) | the handles on a sound's block in `#lanes`: its ends trim, the dots at the corners fade, the grip at the bottom slips. The fades lie over the wave, which stands still under a trim | `timeline/sound-edits.ts` (pure), `timeline/sound-drags.ts`, `timeline/sound-edits.css`; the keys are in `timeline/select-ui.ts`; what is heard: `skills/kapecut/sounds.mjs`; shots: `node scripts/shot-sound.mjs` |
| #100 A sound's volume, mute, solo, lock (built) | the line over the wave and its square points, on a sound's block in `#lanes`; M, S and L under the Lane's name in `#tl-labels`. A press on the line is the block's own until it goes up or down | `timeline/sound-edits.ts` (pure), `timeline/sound-drags.ts`, `timeline/sound-edits.css`; the switches in `timeline/timeline-ui.ts`; the commands and the lock's rule in `timeline/select-ui.ts`; shots: `node scripts/shot-volume.mjs` |
| ADR 0032 Effects tab (built) | `#effects` in `.side`, a tab beside `#templates`; `#stretch-lane` under the markers. A tile carries `application/x-kapecut-tile` while it is dragged over the Timeline | `effects/effects-ui.ts`, `effects/previews.ts` (the moving tiles), `effects/dress.ts` (pure), `effects/effects.css`; `timeline/stretch-lane.ts`; shots: `node scripts/shot-effects.mjs`, a film with all of them: `node scripts/demo-effects.mjs <new folder>` |
| #88 Where it will be posted, safe zone | `#post-to` in the Stage's title row (just "Post to" when the row is under 520 px), `#zone-pop` under it, `#zone` over the picture and under the Note marks | `zone/zone-ui.ts`, `zone/zone.css`; the numbers: `skills/kapecut/safe-zones.mjs` |

**How a panel joins the tabs.** It is a `.window` directly in `main` with an `id`, a `.titlebar` with a `.title`, and `data-tab="Name"`.
That puts it in the small window's column, in page order. `data-place="log"` too makes it share the place of Notes in every
window, as the Crew log does before `#notes`. While
it is `hidden` it has no tab. The first one in page order is in front until the user picks another or code calls
`panels.show(id)`; `panels.prefer(id)` makes one the first of its own place, which small windows ignore. A panel behind keeps its size and scroll, unseen.

## Style screen

Reference: "Pick a style" in the prototype. Its three tall tiles are one row of a wall that scrolls: tiles share one height and are
as wide as their film's shape, so every format sits in the same rows. Up to three stand at 62% of the window's height, as in
the prototype; more are 30%, with the kinds and the search above them. The picked tile is a little larger and has
the accent outline. The right column, 260 to 330 px, says what the picked one brings.

The empty state (no Project open) and the Scene error state are part of the layout too. Sizes and colours come from
`tokens.css`; where the Lane and Crew colours may go is in [look.md](look.md#lane-and-crew-colours).
