# The editor by hand: one window that is easy to find your way in

For KapeCut 0.2.0 and the version after. It goes with a drawing you can click through, `.scratch/editor-ui/index.html` (not in the
repo: one file, opens by double click, works offline). In the drawing the dragging, snapping, trimming, zooming and panel
sizing are real, so they can be judged by hand, and the arrows are KapeCut's own Crew code. Its looks are KapeCut's own
tokens, fonts and icons ([look.md](look.md)).

"The reference" below is a free web editor under the MIT licence, an older, working version of it. It was read, not run in this
study, so its numbers come from its code. "What people know" is what people who come from the best known desktop editor expect;
it comes from public guides, never from that app itself.

## The idea

1. KapeCut is an AI video editor. The ask box is right under the picture on every screen: say what to change, and see and choose which
   AI, account and model does it. All of it can be changed by hand in the same window.
2. The Crew works in the open, in that same window. Its arrows fetch your clips, carry them to the Timeline, press the tools and move
   the sliders. Replay build shows it again for any film, with one button that is always in sight.
3. Everything has one place: what you can add at the left, the picture in the middle, the thing you picked at the right, the Timeline
   along the foot.

## 1. What a beginner does, in today's app

Counted from the code and from pictures of the released app, not from watching people. "Joining" is what the branches by-hand,
effects, voiceover and home add; there the panels were looked at too. The last column was done with a real mouse in the drawing, at
1440 x 900 and at 1000 x 600, and every press was counted.

| Task | Today | With the joining branches | Where they get stuck | In this layout |
|---|---|---|---|---|
| Add a clip | Not by hand: the file goes to the Library, an AI makes the Scene | 1 drag, or 2 clicks | A tile in a 154 px column with a dozen others; nothing says "drag me" | 1 drag or 1 click |
| Cut it | Place the playhead, Mod+B, or Edit > Split: 2 to 3 | Same | There is no Split button to see | 2: place, Split |
| Add words | Not by hand | 3: tab Words, a look, type | The tab is beside Code, far from where clips come from | 2, then type: Words, a look |
| Transition | Cross fade only: a mark on the cut, or Shift+J | 3: Effects, Transitions, a tile | Two rows of tabs wrap in 154 px; its length is set in another panel | 2: Transitions, a tile (or drag it onto the cut) |
| Effect | Not by hand | 3: Effects, Effects, a tile | "Effects" is said twice | 2: Effects, a tile |
| Captions | Not by hand | 3 to 4: tab Captions, on, a look | Beside Code again; captions are not on the Timeline | 2: Captions, Write my captions |
| Music | 1 drag onto the Timeline | Same | Works, but no button says so | 2: Sound, the music |
| Change the size | When the film begins; after that, ask the AI | Same | People look for it at the picture | 2: the size below the picture, a shape |
| Undo | Mod+Z | Same | No button | 1 |
| Export | 1 click; sharpness is a second control beside it | Same | Two controls for one act | 2: Export, Export |
| Ask the AI | Type in the bar under the picture | Same | The bar does not say what it will change | 1: an idea, or type |
| Use another account | Sign out and in | In Settings | Far from where you ask; the list on the bar has the AIs, not their accounts | 2: the AI button, the account |
| Replay build | R, or the button above the Timeline | Same | It looks like the other buttons there | 2: the button, Enter |

The three largest faults behind that table:

- **Pressing a clip on the Timeline and pulling does not move it.** It moves the playhead. Changing the order is only possible in the
  Scenes grid of the Library. This is the first thing anybody tries.
- **The controls of one thing are in up to three panels**, and four or five narrow columns ask for attention at once.
- **Half of the window (Code, Motion, Crew log) is empty for a film made by hand.**

## 2. The layout

```
 Home  logo  File Edit Clip Sound Crew   name of the film        Your Crew ooooooo   What's new   Export
+------+-----------------+--------------------------------------+----------------------+
| tabs | what the tab    |  the picture                         | what you picked      |
| with | holds           |                                      |  its controls        |
| names|                 |  time   |< play >|   size zone full  |                      |
|      |                 | [This clip x] Say what to change     |                      |
|      |                 | [Claude, Work v] ideas   pin pen send|                      |
+------+-----------------+--------------------------------------+----------------------+
| Undo Redo | Split  Cut before  Cut after  Delete | Marker Record  [Replay build]  No gaps Snap | - o-- + Fit |
| names of the rows | Effects, Captions, On top, Clips, Voice, Music                             |
+---------------------------------------------------------------------------------------------+
```

- **One window.** There is no switch between editing and the Crew.
- **A tall film has its picture at the right, over the whole height of the window**, as the tall window has it today, with the ask box
  under it. The Library gets the spare width. One button puts the picture in the middle, and it is remembered. All else keeps its place.
- **Tabs, in the order people know:** Media, Sound, Words, Effects, Transitions, Captions, Colour, and Templates at the foot. No tab
  for something 0.2.0 does not have, so no Stickers. Pictures are in Media, shapes are in Words. Filters and adjustment are one tab,
  Colour. A click on the tab in front closes the column and gives its room to the picture.
- **Every tile works the same way:** click to add it at the playhead, or drag it to where you want it. Transition, effect and colour
  tiles show your own clip, not a sample, and move only while the pointer is on them.
- **The panel at the right follows what is picked:** Clip (Picture, Sound, Speed, Colour, Added), Words (Look, Moves, Place), Sound,
  Transition, Effect, Caption (Line, All lines). Several picked: what they have in common. Nothing picked: the film (size, where to
  post it, captions).
- **Your Crew**, in the header, has a dot for each of the Crew, and lights the ones at work. A press opens Log, Code and Motion in the
  right panel's place; Controls, or picking something, brings the controls back.
- **Replay build** is in the middle of the tool row, with an amber edge and three small arrows, for every film, also one made by hand.
- **Amber is kept for what matters:** the edge of the ask box, Replay build, Export and what is picked. No gaps and Snap have a quiet
  ground when they are on.
- **One height, 28 px, for every control;** play is 32. Spaces are 2, 4, 6, 8, 12, 16, 24 or 32. Text is in two strengths, not three.
- **Every control** has its state for hover, press, on, off and keyboard focus, and a tip with its name and key.

### The ask box

- **It says what it will change:** This clip, These words, This music, The whole film. The x makes it the whole film.
- **It is never folded away.** At 1000 x 600 it is one row, and only the ideas go.
- **The AI button** says who will do it: "Claude, Work". The account is named only when that AI has more than one. A press opens the
  list: each connected AI and account with a check at the one in use, Add an account, Connect another AI. One press on another one
  changes it. No trip to Settings.
- **While the AI works** the box says what is being done in a few words, the seconds, Watch (opens the Log) and Stop. An ask at work
  keeps the account it began with; another pick counts from the next ask, and the list says so.
- **After it:** "Done" with "Undo it", one step like any other.
- **When a plan is used up** the box says so, with Go on, and one button with the name of the other account. What was asked goes on
  where it stopped. KapeCut never changes the AI or the account by itself, and the list says that too.
- The rules and the words are those of ADR 0035 on the branch home: only ChatGPT and Claude can have more than one account, and whose
  they are is said in a window of the system, never in the page.
- **What is there and what is new.** The bar under the picture, the list of AIs on it and the offer when a plan is used up are in the
  app or on the branch home (`agent/ask-ui.ts`, `connect/pick-ui.ts`, `agent/run-ui.ts`). New are: what the ask is about, the ideas,
  accounts and the two Add rows in that list, and the model.
- **The model** is in the same list, "Usual" first. Today KapeCut starts the user's program with its usual one; only an API key has a
  choice. Each program has to say which models it has, as a list of our own would soon be wrong. One that cannot say shows no row.

### Small windows

At 1000 x 600 the same places hold. The names of the tools shrink to icons (Split, Replay build, No gaps, Snap and Fit keep theirs),
the ask box is one row in a wide film, rows are lower. All six rows of the Timeline still show.

### Empty states and names

- Empty film: "What film do you want to make?" Two cards side by side: say it, in the ask box, with Make my film; or drop your own
  clips. The three sizes are below. The film takes the size of its first clip unless one was chosen. The Timeline shows dashed rows
  that say what goes where.
- New project has the AI first, then by hand, then a template.
- An empty tab says what to do and has the button for it. It never only says that it is empty.
- Names on screen: Clip, not Strip or Scene. Scene, Part and Lane are for the Code and the Parts of a clip an AI made.
  Words, not Text. Sound, not Audio. See-through, not Opacity. "Cut before" and "Cut after", not Trim. "No gaps", not Ripple or Magnet.
- Right click and three dots open the same menu: on clips, words, sounds, transitions, tiles, and on Home's cards. Delete is last.
- **Delete asks nothing.** Undo brings it back. Today a Scene asks first; that stays only where a file on the disk goes.

### Panels you can size

Three edges: the Library, the right panel, the Timeline. A pull sizes, a double click puts back, arrow keys work on a focused edge
(16 px, with Shift 48). Least sizes: 240, 224 and 150 px; the picture always keeps 300. Pulling the Library far to the left closes
it. Sizes are kept for the next start. Crew > Put the panels back undoes all of it.

## 3. The Crew in this window

The look, motion, names and sounds of the live build and of Replay build are approved, and stay. What changes is where the arrows go.

- **They fetch from where things live now:** a clip from its tile in Media, words from the tab Words, music from Sound. If that tab is
  not in front, the thing comes from the tab's icon. The tab in front at the left stays.
- **They bring it to the real rows** of the Timeline and to the picture, and press Split and the other tools.
- Until words, captions and effects have rows of their own (step 12), their arrows go to the picture only.
- **They work the controls.** On a small ask ("make it warmer") the arrow goes to the Warmth slider and pulls it while the picture
  changes; if it is behind another tab of the right panel, it presses that tab first and goes back after. If nothing of the kind is open, it works on the clip on the Timeline. It never takes a control the user has in hand.
- **The person stays where they are.** The Log may open by itself only while an AI makes a whole film and nothing is picked; after it
  the controls come back.
- **An arrow lets every press through,** and at work its name tag hangs beside the name of what it changes. On its way it may cross text,
  and in a small window its tag may touch the number beside a slider for a moment.
- **Replay build** ends with its burst, then plays the film. Escape, Stop or a press brings back everything as it was. With less motion
  switched on it is calm and has no burst.
- **Parts of a clip made by an AI:** a double click, or "Show its Parts" in its menu, opens their Lanes under the clips.

### What has to change in the Crew's code

The drawing runs `crew/` and `replay/replay.ts` as they are, with four small changes made as it is built:

| File | Change | Why |
|---|---|---|
| `crew/show.ts`, two places | `at.from()` is told which thing it is for | Each kind is fetched from its own tab, not all from one place |
| `replay/replay.ts`, `clipAt` | Asks the window where clip number i comes from | It flies from its own tile |
| `replay/replay.ts`, `planReplay` | Takes extra steps from the window | Tools, tabs and sliders are worked too |
| `replay/replay.ts`, `place()` | One new kind of spot: a place the window names | The same |

What ties the Crew to today's window is `crew/show-ui.ts` and `replay/replay-ui.ts`. They look for the Scenes grid, the swatches, the
Part list, the Code and the moves lane by name. The drawing has its own short version of both. In the app:

- `show-ui.ts`: `tile`, `swatch` and `seat` look in the tabs and at the header's dots; new rows get an owner: captions and words the
  one for type, pictures and shapes the one for layout, effects the one for light, voice and music the one for sound.
- `replay-ui.ts`: `measure()` and the `Room` it gives have the new places; what is behind a tab or closed gives none, and its steps are
  left out, as they are today for a panel that is behind.
- **New: the route to a control.** Reach it, press its tab, press or pull it, bring a tile. It uses the Crew's own bodies and motion,
  but the route is not in KapeCut yet. It was written for the drawing.
- `crew/live-ui.ts`: the arrow of a run that only reads goes to the picture or the clip, not to a Code panel that is closed.

In the drawing the AI's answers, its Code and its log are made up. The arrows are not.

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
95 of 100 took under 18.4 ms. In a Replay build it was 16.7 and 18.4 ms too: 60 a second in the middle, with a few Frames late by
under 2 ms. The app has to meet the same number with real Scenes.

### What differs from the reference's layout, and why

- **Names under the tabs.** The reference has icons only, with names on hover. A beginner reads.
- **Tools closer to the hand:** ten named tools instead of fifteen icons; what is rarely used is in the menus.
- **The size is at the picture,** not in a settings tab. That is where people look when it is wrong.
- **An empty right panel helps** instead of saying that it is empty.
- **The ask box under the picture, and the Crew,** which it does not have.
- **The Timeline is about a third of the height,** not half. The picture and the ask box need it.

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
| Scenes grid | Goes. The Timeline does its work, and the tiles are in Media |
| Light swatches | Move: the tab Colour |
| Templates tab | Moves: last in the row of tabs |
| Words and Captions beside Code (by-hand) | Move: tabs at the left; the controls of one thing at the right |
| Effects tab with three tabs in it (effects) | Moves: Effects, Transitions and Colour, each a tab |
| Controls in Motion and over the picture | Move: the right panel |
| Stage's title row | Goes. Note and pencil move to the ask box, safe zone below the picture |
| Ask bar under the picture | Stays there and grows: what it is about, ideas, Note and pencil |
| List of AIs on the ask bar | Stays, and gets accounts, the model, Add an account and Connect another AI. Names and removing stay in Settings |
| Transport in the Timeline's row | Moves: below the picture |
| Post to, safe zone, sharpness | Move: the film's panel, below the picture, inside Export |
| Code, Motion, Crew log | Move: Your Crew, in the right panel's place, one press away |
| Part Lanes, moves lane | Stay on the Timeline, opened with the Parts button above the Timeline |
| Notes | Stay: pins on the picture, sent from the ask box |
| Crew dock | Moves: the dots of Your Crew in the header |
| Live build, sounds of the Crew | Look, motion and sounds stay. The arrows go to the new places |
| Replay build | Stays, for every film. Its button gets the middle of the tool row and a look of its own |
| Loop, range, J K L, volume points, speed, roll and slide | Stay, with the same keys. Loop is beside the ruler, the range on it |
| "Delete Scene?" | Goes, Undo is enough |
| Two layouts, wide and tall | One set of places. Only a tall picture stands at the right, at full height, with a button for the middle |

## 7. Build order

**0.2.0** marks the smallest set that changes the feel. **Built**: how it came out is in [editor-layout.md](editor-layout.md).

| | Step | Touches | From the reference | |
|---|---|---|---|---|
| 1 | The new places: tabs at the left, picture, right panel, Your Crew in its place. The panels of the joining branches move in | `index.html`, `panels/`, `library/`, `styles/`, by-hand's and effects' panels | | **0.2.0**, built |
| 2 | The arrows find the new places: the four changes and the two window files of section 3. In the same release as 1, never after it | `crew/`, `replay/` | | **0.2.0**, built |
| 3 | The ask box: in sight on every screen, what it is about, its steps and Stop; the empty film that begins with it | `agent/`, `notes/`, `new-project/` | | **0.2.0**, built |
| 4 | The AI button: accounts and the model in its list, add, connect, and the offer when a plan is used up beside the ask box | `connect/pick-ui.ts`, `connect/accounts-ui.ts` of home, `agent/run-ui.ts`, `main/agents.ts` | | **0.2.0**, built |
| 5 | Replay build in the tool row, for a film made by hand too | `replay/`, `timeline/` | | **0.2.0**, built |
| 6 | The right panel follows what is picked; arrows work its controls | `panels/`, `timeline/selection.ts`, `crew/` | | **0.2.0**, built |
| 7 | Drag clips on the Timeline: lift, gap, outline, edge scrolling | `timeline/press.ts`, `drag.ts`, `strip-tool.ts`, `timeline-ui.ts` | `timeline/hooks/use-edge-auto-scroll.ts`, `timeline/components/drop-target.ts` | **0.2.0**, built |
| 8 | Tools above the Timeline, zoom slider, Q and W, higher clip rows with pictures | `timeline/`, `menus/commands.ts` | `timeline/zoom-utils.ts` (the slider's sum only) | **0.2.0**, built |
| 9 | Tiles: click adds, drag lands anywhere, + on hover, one menu for right click and three dots | `library/`, `menus/` | | **0.2.0**, built |
| 10 | Empty states and plain names | `index.html`, `new-project/`, the panels | | **0.2.0**, built |
| 11 | Sizeable panels (home, part 3) for the new places | `panels/`, `settings/` | | **0.2.0**, built |
| 12 | Words, captions and effects as rows on the Timeline (built, in 0.2.0), snapping among all of them | `timeline/snap.ts`, new rows | `timeline/snapping/`, `timeline/placement/` | After |
| 13 | Handles on the picture: hit area, turn, cursors | `stage/`, by-hand's `over` | `preview/preview-snap.ts` | After |
| 14 | Size changed at any time, with a choice of how clips fit | `scenes/`, `export/`, `zone/` | | After |
| 15 | Clip pulled up over the film; several moved at once | `timeline/` | `timeline/group-move/`, `timeline/group-resize/` | After |
| 16 | Gaps that stay, if wanted: a new ADR first | ADR 0013, play, export, the skill | | After |
| 17 | Stickers, with their tab | `library/` | | After |

Steps 1 to 5 are one piece: the new places without the arrows, or without the ask box, are not KapeCut. If time is short after that,
7, 8 and 6 change the feel most, in that order.

**Code from the reference.** Only pure sums are worth taking, the files named above; its screens are built on another framework and
its film is another shape. Each file that is carried over keeps its MIT copyright line, and the notice goes with the third-party
notices the app ships. Its name, logo, icons, fonts, stickers, sounds and pictures are not taken. An idea or a number taken without
code needs no notice.

**Icons.** The drawing uses KapeCut's icons and a few drawn for it on the same grid (words, captions, split, snap and others). In the
app those come from the licensed set.

## 8. Open for the owner

1. **A tall film's picture:** at the right over the whole height, or in the middle? Advice: at the right. It is about 1.7 times as tall there
   at 1440 x 900, and the button for the middle is remembered.
2. **The Log while the AI makes a whole film:** should it open by itself at the right? Advice: yes, but only when nothing is picked, and
   the controls come back when the film is ready.
3. **The button that lets gaps stay:** in 0.2.0 or later? Advice: later. It touches the film's file, play, export and the AI's rules,
   and a beginner is better off without gaps.
