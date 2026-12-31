# Look: ink + amber + grain

Every value lives in `src/renderer/styles/tokens.css`; the names below are its variables. A new colour or size goes
there as a variable before any UI uses it.

- Ground: warm ink `--bg` with the fine grain tile (`src/renderer/styles/grain.png`) over it. Panels one step
  lighter: `--panel`, `--panel-2`.
- One accent: amber `--accent`. Used on the main action, the key words of a headline, the active file or tab, and
  small mono labels. Nothing else is coloured, with one exception: [Lane and Crew colours](#lane-and-crew-colours).
- Text: cream `--text`, muted `--muted`, dim `--dim`.
- Type: Archivo Black (`--display`) for headlines, heavy and tight; a clean sans (`--sans`) for body; mono
  (`--mono`) in small caps with wide tracking for eyebrows and labels.
- Panels: a thin 1 px `--frame` line, `--radius` (6 px) corners, a low title row with a small mono title in caps. No dots.
  What floats over them (Settings, Guide, a confirm) has rounder corners, `--radius-float`, and a shadow.
- Main button: solid amber, dark text, 6 px corners.
- Pixel KAPE stands beside the windows, not inside a card.
- Colour stays flat: no glow, no gradient on text, no second accent colour. One exception to "no glow": [the Crew's light](#the-crew-at-work). The Lane and Crew colours are not accents.

## Lane and Crew colours

The one exception to "one accent" (#66): eight muted colours, one per Crew member. A Lane has the colour of the member
that works on it.

| Token | Lane | Crew member |
|---|---|---|
| `--crew-scenes` | scenes | scenes |
| `--crew-layout` | layout | layout |
| `--crew-type` | type | type |
| `--crew-camera` | camera | camera |
| `--crew-light` | light | light |
| `--crew-sound` | sound | sound |
| `--crew-code` | none | code |
| `--crew-review` | none | review |

- **Allowed on**: Lanes (clips, waves, dots, and the same dot beside a Part's name in the Stage header or Parts list),
  the Crew (dock, cursors, name tags, trails, boxes, the dot beside a Crew log line) and Light swatches. Nowhere else:
  not on buttons, menus, focus, selection, the playhead or code colouring.
- A Light swatch shows the film's own colour, from the `color` of a `light` Part, not one of these tokens.
- The moves Lane has no colour of its own: each dot takes the colour of its Part's Lane, and a beat of
  `window.EVENTS` the sound's, as that is where a sound effect belongs.
- Text on any of the eight is `--on-crew`, dark in every theme, at 4.5:1 or better. That holds for the token as it is:
  a clip at rest is not darkened under its label, and the one under the playhead gets lighter.
- They are fills, not text colours: 3:1 on `--bg`, too low for small text in Coffee and Light. A name beside a dot
  stays `--text` or `--muted`.
- Dark sets them and Glass uses the same. Coffee and Light set their own, deeper, so they show on a pale ground. System
  follows Dark or Light. `src/renderer/styles/crew-colours.test.ts` holds both ratios.

## The Crew at work

What a cursor does (#118) is in its tag, beside its name, in the same type: at most a few words, never a second box.

- Everything a cursor carries moves by springs, never on a fixed-length curve: it lags the hand, leans and stretches with
  speed, and settles once. Long clips lean less, heavy ones slow the hand.
- What is carried is lifted by a shadow (`--lift`), not by a colour. It stays as readable as it was.
- The tag stays clear of the clip in hand and inside the Timeline, and turns to the left where it would run out of it.
- A colour that changes soaks in without a swing, as one that shot past would flash.
- Reduce motion: nothing travels. The change is there, and the cursor stands beside it with its words.
- A clip of a page that is not saved yet has a dashed line in its Lane's colour and only a faint fill. Saved, it is an ordinary clip in the same place.
- Between two things heard a cursor rests where the last work was. It never wanders to look busy.
- The Scene being written or checked has its Strip lit (`data-now`), also among the Scenes still to come.
- "Follow your AI" stands in the bar under the picture, only once the user has taken over. The picture keeps its size.
- **Light** (ADR 0026): a fast cursor leaves a ribbon of light in its member's colour. A Replay build has more of it: rings where a Scene lands, shapes that sweep the
  window in the film's own light colours, rays at the burst. Always a line with a pale core, gone within a second, never a glow behind a panel or text. It adds up on
  Dark and Glass; on Light and Coffee it is the deep colour round a pale core.
- In a Replay build no arrow flies for show (ADR 0026): each does one thing the film has, in the hand of the member whose work it is, then the next, or it goes home. What it gives a Part on the Stage is drawn as a
  thin line in its member's colour, with the true number beside it. At most a dozen write code at once: more in one panel is a heap.
- What is fast in a Replay build is smeared along its way. What is slow is sharp.
- That it is a replay is said beside the clock under the picture, never over the picture, whose first line is often a big title.
- The Crew's sounds are short, round and small: pops, clicks, ticks, air. No boom, no sub bass, no long whoosh. Each is on its picture and on its side.

## Selection

What is picked on the Timeline (#94) has a 2 px `--accent` line with a dark one (`--on-crew`) inside it, so it shows on every Lane
colour in every theme. The Strip under the playhead is lighter, picked or not. A drag around things is a thin accent box.
A Part changed by hand (#102) has a small dot in `--on-crew` at its top right: quiet, and not told by colour alone.

On the Stage (#103) a picked Part has a thin `--accent` frame between two dark lines (`--zone-ring`), so it shows on a film of any
colour, with corners in `--stage-handle`, the same cream in every theme. Its name stands under it. The frame is dashed when its words
go past the box, and the tag says so. A line it catches on runs over the whole picture with its name: Middle, Edge, Safe zone.

The way a Part with points goes (#106) is a dashed `--accent` line on a dark one, with a diamond in `--stage-handle` for each point; the one on
screen is filled with the accent. On its clip each point is a small `--on-crew` diamond at the foot, clear of the name.

## Safe zone

The zone (#88) lies over a film of any colour, so `--zone-shade` and `--zone-edge` are the same in every theme: a dark
veil and a dashed cream line. A Part that reaches under it has a solid accent frame between two dark lines
(`--zone-ring`), so it shows on an amber film too; a Note's box is dashed. It is off until its switch beside the Stage is turned on, a small pill with a
dot, amber when on; then a label on `--film-foot` at its top edge says that it is not in the video.

## A video in a box

On the Follow screen (#115) a box becomes the video dropped in it. What stands on it, names, lengths and buttons, is cream on a dark foot (`--film-foot`) in
every theme, as it lies over a film of any colour. An empty box is a dashed `--dim` line on `--panel`, amber while a file is held over it.

The box beside it, Your files, is a list on `--panel`: a row for each with a still of 48 px, its name in `--text`, what it is in `--muted`, and a cross that takes it out. An
empty one has the main amber button. A sound has the note as its still, a font a few of its letters on white.

## The study of a video

On the Study screen (#117) the bar is `--accent` on `--panel-2`, with a small dot that fades in and out while it works (still with Reduce motion) beside its words. The stills of the video light up from 20% as their Frames are
measured. What was found stands on four Lanes in the colours of scenes, camera, type and sound, `--on-crew` on them; the times in the rows are `--accent`. What nobody is sure of is said in `--muted` after the words.

## A Run

While KapeCut runs the user's AI (#119) a line stands under the Stage: a small `--accent` dot that changes when something is heard from the AI and at no other time (ADR 0027), what is going on in `--text`,
the step at hand and its time in `--muted`. Stop takes Export's place in the header, quiet: `--panel-2` with a `--frame` line. The one button after a Run is the main amber one.

The same step stands at the foot of the Crew log, under a `--frame` line: the dot, the step in weight 600, its time in mono at the right, then the AI's name as a label over its own words in `--muted`. Steps that
are over are lines above it with a hollow `--dim` dot. In a panel of 420 px or more the step is 18 px, else 14.

The picture keeps its size while the AI works, answers and works again: the line has room for two lines of words, always. An answer is in normal weight, and what does not fit opens with **Read all**, which
makes room by itself; a fault comes before what the AI said. "Noted" stands in the room under the box. Only what the user does (a long request, Read all, closing the line) moves the picture.

Under that line is the box for a change (#118), one row that grows with the words, at most 640 px wide: "N asked" quiet and underlined, the field on `--panel-2`,
Ask in amber. What was asked and answered opens over it. It is there for a film begun in KapeCut. Scenes still to come are dashed outlines in the Scenes colour,
with no fill, after the last Scene on the Timeline, or in its place before the first.

## Home

The films stand in a grid (ADR 0034), each still whole on a square of `--stage`, so a tall film and a wide one have the same card. No frame around a card: the still is its edge. Under it the name in `--text`, when it was
opened and its length in `--muted`. The three dots stand beside the name, not over the still, which may have any colour. The first place is a new film: a dashed box with a plus in `--accent`, the one accent there.
A film that is not there now is at 45%, with the reason in words.

## Which AI works

Beside Start, Study and Ask, in one form: "Your AI" small in `--muted` over its name in `--text`, then Change, quiet and underlined. Never amber: the main button beside it
is. Its list is a small floating panel, solid, over or under the control: a tick in `--accent` on the one in use, and Signed in or Connect at the right in `--muted`.
Of two accounts of one AI (ADR 0035) the name of the one in use stands there instead. In Settings each has a row: its name, a field that looks like plain text until it is used, then In use in words or Use this one.

## Code

The Code panel (#71) is coloured in quiet tones, never the Lane and Crew colours: plain text `--muted`, tags and keywords
`--text`, comments `--dim`, strings and numbers `--code-value` (the theme's accent mixed into `--muted`). Lines a save
changed carry `--code-changed`, a faint tint of the accent, and an accent edge for about two seconds. A page that is being
written has the same colours and scrolls along, with the `code` cursor at its last letter.

## Themes

Settings > Appearance > Theme picks Dark (the default), Light, Coffee, Glass or System (#114, #19, #20). System is
Dark or Light, whichever the OS uses, followed live (so on a light OS it moves from 0.0.1's warm paper to the cool
Light). 0.0.1 saved Coffee as `light` and Light as `glass`: `readSettings` renames them in a version 1 settings file,
and the next save writes version 2.

The preload sets `data-theme` on `<html>` before the first paint, and main paints the window's ground the same `--bg`
(`BACKGROUND` in `src/main/settings.ts`, held equal by its test), so no theme flashes another.

### Coffee

The same tokens again under `:root[data-theme='coffee']` in `tokens.css`: warm paper `--bg`, panels a step lighter
(`--panel`) and darker (`--panel-2`), ink `--text`. The grain stays, lighter (`--grain-blend`: soft-light instead of
overlay). The Lane and Crew colours deepen. Nothing else changes: same type,
same single amber.

- The amber darkens (`#965400`) so it reads as text at 5:1 on the paper and still carries `--bg` text on the main
  button.
- `--scrim` (behind the Settings panel) and `--shadow` (under floating panels) are tokens too, lighter in Coffee.

### Light

`:root[data-theme='light']`: cool grey-white, frosted panels over a white wash, no grain, kept exactly as 0.0.1 shipped
it. Its one accent is blue instead of amber (`#0066cc`, 5:1 on its `--bg`).

### Glass

`:root[data-theme='glass']` (#20): Dark's ink, cream and amber, see-through to the desktop. Main gives the window
Windows acrylic (`setBackgroundMaterial`) or Mac vibrancy (`setVibrancy`) and a clear ground, switched live with no
reload. `--tint` (dark ink at 80%) lies over the blur so cream text reads on any wallpaper, `--dim` is a step lighter
than Dark's (4.5:1 on a panel over a white wallpaper), and the panels frost what is under them like Light's. No grain.
On a Mac the panels do not frost: any CSS `backdrop-filter` there paints the whole window opaque over the vibrancy, so
`--frost` is `none` under `data-platform='darwin'` and the vibrancy is the only blur.
Where the OS cannot blur (Linux, Windows before 11 22H2: `blurs` in `src/main/settings.ts`) or the user asked for
reduced transparency, the window paints `--bg` under the same tint: solid ink, panels slightly see-through on it.

Settings itself: left nav, `Settings / <section>` header with Close, cards of rows (label and one line left, control
right), drawn in these tokens. An option that is on or off
(Build the film live) has the small pill switch of the Safe zone: `--accent` on, `--muted` off.

### Brand (#139)

What can be set at the left in cards of rows, the sample at the right: a small tall film that stays in sight while the rest scrolls, over them in a narrow window. A Brand's own colours show only in the sample, the
swatches and the dots on its chip. The two boxes for a logo have a film's dark and light ground (`--film-ink`, `--film-cream`) in every theme. The chip that is open has the accent's edge, the one for new films a tick.

### Cut the silences (#135)

Under the pages of a picked clip that has a voice, one plain button. Pressed, it becomes a box on `--panel-2`: how many pauses and how much shorter in the first line, the three steps, the line that says to listen first,
the pauses with a tick each, and one amber button, **Cut them out**. After the cut the same place lists what is out, with **Put back** on each row.

On the Timeline a pause that goes is dark with amber stripes over the clip, one that stays shows the clip as it is inside a dashed line. So the two differ in more than colour. A mark is a button as high as the Strips.

### Captions in the film (#120)

Drawn by `kc-parts.js`, in the film's colours and not the app's. One plate behind both rows, 86% solid, corners 0.3 of the letters' size; letters
700 and 5.8% of the film's shorter side, smaller only when a word would not fit; the word being said in the accent. No motion: they are read, not
watched. The line under the header is the video tools' own, a second row when both are there.

The line under the header while the download runs says its size, and that the film is made without captions when it is stopped. Its button is **Stop download**, as the study has a Stop of its own. After that
nothing is fetched until the user presses **Get it**.

The question "Captions from what you say?" stands under the notes, and in the row of Study or Start when it is still open there. Its two answers are the
same button, in the look of the taps, and neither is the primary one: only the answer given has the accent's edge and a tick.

