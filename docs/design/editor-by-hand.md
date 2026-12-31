# The editor by hand: one window that is easy to find your way in

For KapeCut 0.2.0 and the version after. It goes with a drawing you can click through, `.scratch/editor-ui/index.html` (not in the
repo: one file, opens by double click, works offline). In the drawing the dragging, snapping, trimming, zooming and panel
sizing are real, so they can be judged by hand. Its looks are KapeCut's own tokens, fonts and icons ([look.md](look.md)).

"The reference" below is a free web editor under the MIT licence, an older, working version of it. It was read, not run in this
study, so its numbers come from its code. "What people know" is what people who come from the best known desktop editor expect;
it comes from public guides, never from that app itself.

## The idea

1. One place to get things, at the left, with named tabs. The picture is in the middle. At the right is one panel, always about
   the thing you picked. The Timeline runs along the whole foot, with its tools above it.
2. By hand and by AI are one window: you change what you picked with the controls, or you ask for the change in the box below them.
3. Watching the AI build is a second view of the same window, called Crew, one click away and exactly as it is today.

## 1. Ten things a beginner does, in today's app

Counted from the code and from pictures of the released app, not from watching people. "Joining" is what the branches by-hand,
effects, voiceover and home add; there the panels were looked at too.

| Task | Today | With the joining branches | Where they get stuck | In this layout |
|---|---|---|---|---|
| Add a clip | Not by hand: the file goes to the Library, an AI makes the Scene | 1 drag, or 2 clicks | A tile in a 154 px column with a dozen others; nothing says "drag me" | 1 drag or 1 click |
| Cut it | Place the playhead, Mod+B, or Edit > Split: 2 to 3 | Same | There is no Split button to see | 2: place, Split |
| Add words | Not by hand | 3: tab Words, a look, type | The tab is beside Code, far from where clips come from | 3: Words, a look, type |
| Transition | Cross fade only: a mark on the cut, or Shift+J | 3: Effects, Transitions, a tile | Two rows of tabs wrap in 154 px; its length is set in another panel | 2: Transitions, a tile (or drag it onto the cut) |
| Effect | Not by hand | 3: Effects, Effects, a tile | "Effects" is said twice | 2: Effects, a tile |
| Captions | Not by hand | 3 to 4: tab Captions, on, a look | Beside Code again; captions are not on the Timeline | 2: Captions, Write my captions |
| Music | 1 drag onto the Timeline | Same | Works, but no button says so | 1 drag or 2 clicks |
| Change the size | When the film begins; after that, ask the AI | Same | People look for it at the picture | 2: the size below the picture, a shape |
| Undo | Mod+Z | Same | No button | 1 |
| Export | 1 click; sharpness is a second control beside it | Same | Two controls for one act | 2: Export, Export |

The three largest faults behind that table:

- **Pressing a clip on the Timeline and pulling does not move it.** It moves the playhead. Changing the order is only possible in the
  Scenes grid of the Library. This is the first thing anybody tries.
- **The controls of one thing are in up to three panels**, and four or five narrow columns ask for attention at once.
- **Half of the window (Code, Motion, Crew log) is empty for a film made by hand.**

## 2. The layout

```
 Home  logo  File Edit Clip Sound View   name of the film        dots  [Edit | Crew]  What's new  Export
+------+-----------------+--------------------------------------+----------------------+
| tabs | what the tab    |  the picture                         | what you picked      |
| with | holds           |                                      |  its controls        |
| names|                 |  time   |< play >|   size zone full  |  Ask for a change... |
+------+-----------------+--------------------------------------+----------------------+
| Undo Redo | Split  Cut before  Cut after  Delete | Marker Record    No gaps  Snap  - o-- + Fit |
| names of the rows | Effects, Captions, On top, Clips, Voice, Music                             |
+---------------------------------------------------------------------------------------------+
```

- **Wide and tall films use the same places.** Today they have two layouts, so a person who makes both learns two apps. For a tall
  film one button puts the picture at the right over the whole height of the window, as the tall window has it now. It is remembered.
- **Tabs, in the order people know:** Media, Sound, Words, Effects, Transitions, Captions, Colour, and Templates at the foot. No tab
  for something 0.2.0 does not have, so no Stickers. Pictures are in Media, shapes are in Words. Filters and adjustment are one tab,
  Colour. A click on the tab in front closes the column and gives its room to the picture.
- **Every tile works the same way:** click to add it at the playhead, or drag it to where you want it. Transition, effect and colour
  tiles show your own clip, not a sample, and move only while the pointer is on them.
- **The panel at the right follows what is picked:** Clip (Picture, Sound, Speed, Colour, Added), Words (Look, Moves, Place), Sound,
  Transition, Effect, Caption (Line, All lines). Several picked: what they have in common. Nothing picked: the film (size, where to
  post it, captions).
- **Ask for a change** is at the foot of that panel in every state. It says what it is about ("About Twelve months"), offers two or
  three asks that fit, and has the Note pin and the pencil. While the AI works there is one line with the step, the time and Stop.
  After it: "Done" with "Undo it", one step like any other. It never opens by itself and never covers anything.

### Small windows

At 1000 x 600 the same places hold. The names of the tools shrink to icons (Split, No gaps, Snap and Fit keep theirs), the suggestions
above the ask box go, rows are lower. The Timeline scrolls up and down when it has more rows than room.

### Empty states and names

- Empty film: "Drop your clips here", one amber button, three sizes. The film takes the size of its first clip unless one was chosen.
  The Timeline shows three dashed rows that say what goes where. The right panel has the first three steps.
- An empty tab says what to do and has the button for it. It never only says that it is empty.
- Names on screen: Clip, not Strip or Scene, in the Edit view. Crew keeps Scene, Part and Lane. Words, not Text. Sound, not Audio.
  See-through, not Opacity. "Cut before" and "Cut after", not Trim. "No gaps", not Ripple or Magnet.
- Right click and three dots open the same menu: on clips, words, sounds, transitions, tiles, and on Home's cards. Delete is last.
- **Delete asks nothing.** Undo brings it back. Today a Scene asks first; that stays only where a file on the disk goes.

### Panels you can size

Three edges: the Library, the right panel, the Timeline. A pull sizes, a double click puts back, arrow keys work on a focused edge
(16 px, with Shift 48). Least sizes: 232, 224 and 150 px; the picture always keeps 300. Pulling the Library far to the left closes
it. Sizes are kept for the next start. View > Put the panels back undoes all of it.

## 3. The Crew view: live build and Replay build

Both were approved and stay exactly as they are: look, motion, sounds, cursors, the dock, the moving panels.

- **Crew is today's window**, with its Code, Motion, Crew log, Notes, all Lanes and the Replay build button. The switch is in the
  header. It does not change the film, only what is around the picture.
- When an AI makes a whole film, or a new Scene, the window goes to Crew by itself, as today's shows the build today. A small ask
  (warmer, shorter, bigger) stays in Edit; a dot on Crew says that something is going on there.
- The menu's Replay build and R go to Crew first, play, and come back to the view you were in.
- Parts of a Scene made by an AI are edited in Crew, where the Lanes are. A double click on such a clip in Edit goes there.

The drawing shows Crew as a likeness only, and not the double click: its Code and log are made up, and Replay build just plays the film.

## 4. What makes the reference smooth, and what KapeCut does

Paths are in `src/renderer/`. Ours are from the code of this branch.

| | The reference | KapeCut today | Do |
|---|---|---|---|
| While you drag a clip | Its block follows the pointer by a transform; the film is written on release | A clip on the Timeline cannot be dragged; Parts and sounds follow well (`timeline/drag.ts`) | **Carry over** the idea for clips, and make better: the others open a gap while you drag |
| Waits until release | The film, saving, the undo step | Same (`timeline/film-edits.ts`) | Keep ours |
| Pointer must move first | 5 px | 4 px (`timeline/press.ts`) | Keep ours |
| Snapping distance | 10 px, to the nearest | 8 px, to the nearest (`timeline/snap.ts`) | Keep ours |
| Snaps to | Edges, playhead, points, bookmarks | Edges, playhead, markers, beats and more | Keep ours, add words and captions |
| Snap line | 2 px, 40 % strong, no words | A line with its name (`timeline/snapping.ts`) | Keep ours |
| Skip snapping | A button only | A button, Shift+N, hold Alt | Keep ours |
| Where a drop lands | A 2 px line between rows, an 80 px picture at the pointer | An outline for sounds | **Make better**: the gap opens, an amber outline of the true length, and "Place 3 of 5" |
| Zoom | Round the playhead; 30 a step at most; the scroll place saved after 300 ms | Round the pointer; 40 px a Frame at most (`timeline/timeline-ui.ts`) | Keep ours |
| Zoom slider | 112 px, - and + | No slider | **Carry over** the slider; add Fit beside it |
| Scrolling at the edge | Zone 100 px, up to 15 px a Frame, faster nearer the edge | Goes only as far as the pointer passes the edge (`timeline/timeline-ui.ts`) | **Carry over** the ramp, with a 72 px zone |
| Trimming | 8 px ends, only on the picked clip | Ends on hover, a readout, the Frame at that end in the picture (`timeline/trim.ts`) | Keep ours; show the ends on the picked clip too |
| Picking several | A box after 5 px, with Mod to add | A box, Shift and Mod (`timeline/marquee.ts`) | Keep ours |
| Handles on the picture | 10 px, 18 px to hit; snap 8 px; turning snaps to 90 degrees within 5 | In by-hand: handles and lines | **Carry over** the 18 px hit area and the 5 degree snap |
| Cursors | Resize arrows that turn with the thing; grab hand on clips | Resize on ends | **Carry over** both |
| Hover and focus | A ring on tiles, a + on hover; focus often not to be seen | Focus always to be seen | Keep our focus, **carry over** the + |
| Row heights | Video 65, sound 50, words 25, 6 px apart | Scenes 26, others 18 | **Carry over** the idea: clips 64 with their pictures, sound 34, words 24, 4 px apart |
| Small motions | 100 to 200 ms | `--dur-fast` 160 ms, springs 353 ms | Keep ours |
| Panels | 25, 50, 25 %; Timeline half the height; 4 px to grab | Fixed; sizeable panels are planned as part 3 of home | **Carry over**: sizes kept; ours 6 px to grab |

Measured in the drawing, in a hidden browser on one Mac: while a clip was dragged across the film, the middle Frame took 16.7 ms and
95 of 100 took under 17.6 ms, so 60 a second held. The app has to meet the same number with real Scenes.

### What differs from the reference's layout, and why

- **Names under the tabs.** The reference has icons only, with names on hover. A beginner reads.
- **Tools closer to the hand:** ten named tools instead of fifteen icons; what is rarely used is in the menus.
- **The size is at the picture,** not in a settings tab. That is where people look when it is wrong.
- **An empty right panel helps** instead of saying that it is empty.
- **The ask box,** which it does not have.
- **The Timeline is about 36 % of the height,** not 50 %. A tall picture needs the height.

## 5. What people know: have, add now, later

"Now" is 0.2.0. Several rows are on a joining branch, not in the released app.

| They expect | KapeCut | |
|---|---|---|
| Tabs top left: Media, Audio, Text, Effects, Transitions, Captions, Filters, Adjustment | The things are on the joining branches, in other places | **Now**: one row of tabs, our plain names, the same order |
| Stickers | None | Later, with the tab |
| The right panel follows what is picked | Spread over Motion, the Library column and Code's place | **Now** |
| Drag a clip to another place on the Timeline | Only in the Scenes grid | **Now** |
| Clips close their own gaps | Yes, always: a film has no gaps (`timeline/select-ui.ts`, ADR 0013) | Have |
| A button to let gaps stay | None. A gap would be a new thing in the film's file, and in play, export and the AI's rules | Later. The drawing has it so it can be tried |
| A separate button for snapping | Yes, Snap | Have |
| A zoom slider | Buttons and wheel | **Now** |
| Clip pulled up lies over the film | by-hand has clips on top, by a button | Later as a pull; the menu item now |
| Sizeable panels | Planned as part 3 of home | **Now** |
| Home: a large New project, films below in a grid | home has it, New project as the first card | Have. Making that card larger is for that branch |
| Undo button | Keys and menu only | **Now** |

### Keys

What people know comes from public guides and lists by others, which differ in places. Treat it as a lead.

| Act | They press | KapeCut today | Do |
|---|---|---|---|
| Play | Space | Space | Have |
| Split | Mod+B | Mod+B | Have |
| Cut off before the playhead | Q | Alt+[ | **Add Q** beside it. Q is free |
| Cut off after the playhead | W | Alt+] | **Add W** beside it. W is free |
| Delete | Delete, Backspace | Same | Have |
| Copy, cut, paste, duplicate | Mod+C, X, V, D | Same | Have |
| Undo, redo | Mod+Z, Shift+Mod+Z | Same | Have |
| Marker | M | Shift+M; M mutes the sound | Keep ours. A marker button is now to be seen |
| Whole film in view | Shift+Z | Shift+Z | Have |
| Zoom | Mod with + and - | + and - | **Add** Mod with + and - on the Timeline |
| Export | Mod+E | Mod+E | Have |
| Snapping | N | Shift+N; N is a new Note | Keep ours. The button shows the key |
| No gaps | P | P is the pencil | No key while there is no such button |

## 6. What moves, stays, goes

| Today | Then |
|---|---|
| Library column, 154 px | Moves: the tab Media |
| Scenes grid | Stays in Crew. In Edit the Timeline does its work |
| Light swatches | Stay in Crew |
| Templates tab | Moves: last in the row of tabs |
| Words and Captions beside Code (by-hand) | Move: tabs at the left; the controls of one thing at the right |
| Effects tab with three tabs in it (effects) | Moves: Effects, Transitions and Colour, each a tab |
| Controls in Motion and over the picture | Move: the right panel |
| Stage's title row | Goes in Edit. Note and pencil move to the ask box, safe zone below the picture |
| Transport in the Timeline's row | Moves: below the picture |
| Post to, safe zone, sharpness | Move: the film's panel, below the picture, inside Export |
| Code, Motion, Crew log, Notes, Part Lanes, moves lane | Stay in Crew |
| Live build, Replay build, sounds of the Crew | Stay exactly |
| Loop, range, J K L, volume points, speed, roll and slide | Stay, with the same keys. Loop and range are in the View menu |
| "Delete Scene?" | Goes, Undo is enough |
| Two layouts, wide and tall | One, with the picture at full height as a choice |

## 7. Build order

Each step is one pull request that leaves the app whole. **0.2.0** marks the smallest set that changes the feel.

| | Step | Touches | From the reference | |
|---|---|---|---|---|
| 1 | Edit and Crew: the switch, Crew is today's window, Edit starts as a copy of it | `index.html`, `panels/`, `styles/`, `crew/` | | **0.2.0** |
| 2 | The row of tabs, and the panels of the joining branches moved into it | `library/`, `panels/`, by-hand's and effects' panels | | **0.2.0** |
| 3 | The right panel follows what is picked, with the ask box at its foot | `panels/`, `timeline/selection.ts`, `notes/`, `agent/` | | **0.2.0** |
| 4 | Drag clips on the Timeline: lift, gap, outline, edge scrolling | `timeline/press.ts`, `drag.ts`, `strip-tool.ts`, `timeline-ui.ts` | `timeline/hooks/use-edge-auto-scroll.ts`, `timeline/components/drop-target.ts` | **0.2.0** |
| 5 | Tools above the Timeline, zoom slider, Q and W, higher clip rows with pictures | `timeline/`, `menus/commands.ts` | `timeline/zoom-utils.ts` (the slider's sum only) | **0.2.0** |
| 6 | Tiles: click adds, drag lands anywhere, + on hover, one menu for right click and three dots | `library/`, `menus/` | | **0.2.0** |
| 7 | Empty states and plain names | `index.html`, `new-project/`, the panels | | **0.2.0** |
| 8 | Sizeable panels (home, part 3) for the new places | `panels/`, `settings/` | | **0.2.0** |
| 9 | Words, captions and effects as rows on the Timeline, snapping among all of them | `timeline/snap.ts`, new rows | `timeline/snapping/`, `timeline/placement/` | After |
| 10 | Handles on the picture: hit area, turn, cursors | `stage/`, by-hand's `over` | `preview/preview-snap.ts` | After |
| 11 | Size changed at any time, with a choice of how clips fit | `scenes/`, `export/`, `zone/` | | After |
| 12 | Clip pulled up over the film; several moved at once | `timeline/` | `timeline/group-move/`, `timeline/group-resize/` | After |
| 13 | Gaps that stay, if wanted: a new ADR first | ADR 0013, play, export, the skill | | After |
| 14 | Stickers, with their tab | `library/` | | After |

If time is short, 4, 5 and 3 change the feel most, in that order. Steps 1 and 2 make room for 3.

**Code from the reference.** Only pure sums are worth taking, the files named above; its screens are built on another framework and
its film is another shape. Each file that is carried over keeps its MIT copyright line, and the notice goes with the third-party
notices the app ships. Its name, logo, icons, fonts, stickers, sounds and pictures are not taken. An idea or a number taken without
code needs no notice.

**Icons.** The drawing uses KapeCut's icons and a few drawn for it on the same grid (words, captions, split, snap and others). In the
app those come from the licensed set.

## 8. Open for the owner

1. **A tall film's picture:** in the middle, or at full height at the right? Advice: in the middle at first, one button for the other,
   and it is remembered.
2. **When the AI makes a whole film:** should the window go to Crew by itself? Advice: yes for a whole film, no for a small ask.
3. **The button that lets gaps stay:** in 0.2.0 or later? Advice: later. It touches the film's file, play, export and the AI's rules,
   and a beginner is better off without gaps.
