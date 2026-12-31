# 0011 A Template is a folder, the Style is its copy

A Template is one folder in `skills/templates/`, beside the Agent's instructions and shipped unpacked like them, so any
Agent can read it. The style screen lists the folders it finds there: adding a Template is adding a folder.

```
<folder>/
  template.json      the card, for the style screen
  style.md           the guide, for the Agent: colours, type, layout, motion, pace, what to avoid
  examples/*.html    finished Scenes with Parts (ADR 0009)
  motion.js          the motion helper those Scenes load; it finds the fonts beside itself
  kc-parts.js        a copy of the one in skills/kapecut (ADR 0015), so the examples open alone
  fonts/             optional, each with its licence
  project.json       lists the examples as a film
  clip.mp4           that film, exported by KapeCut, small and silent (up to 8 MB)
  still.jpg          one Frame of the clip (up to 1 MB)
```

```json
{
  "version": 1,
  "name": "Paper Cutout",
  "line": "Torn paper, one colour and one huge word at a time.",
  "kinds": ["story", "how-to"],
  "goodFor": "Stories, tips, quotes",
  "bring": "Your words and up to 4 photos",
  "colors": ["#efe6d2", "#1f6b46"],
  "formats": ["9:16", "1:1"]
}
```

All of it is required but `fonts/`. A look that somebody else made has their name and licence in one more field, `credit` (up to 80 characters), which the
app shows with the card, and the full text of that licence in `LICENSE.txt`. The first of `formats` (`9:16`, `16:9`, `1:1`) is the clip's. `"standIn": true` marks
one that only holds a place; none ships (#82), and the tests have theirs in `src/e2e/fixtures/templates/`. The filters on the wall are the `kinds` of the cards; nothing in the app names one.

**The folder is a Project.** Its examples open in KapeCut, pass the final check and export with the tools a film has, so the
clip is what the Agent gets, not a picture of it (`npm run template:clip -- <folder>`). Examples load `../motion.js`:
that path holds in the Template, in the Template opened as a Project, and in `style/` of a user's Project.

**The motion helper takes Parts.** `kcParts` holds the values, `motion.js` the moves. A move is given a Part as the drawing gets it and
reads everything from there, so what the user changes by hand shows in every Template alike:

```js
window.renderAt = kcParts(
  [
    { id: 'paper', lane: 'light', label: 'paper', from: 0, color: '#e9e6df' },
    { id: 'line', lane: 'type', text: 'Just a stand-in', from: 0.15, x: left, y: top, w: S * 0.76, h: S * 0.11, size: S * 0.105, color: '#1d1c1a', ease: 'settle' },
  ],
  (t, { paper, line }) => {
    motion.ground(g, t, paper)
    motion.words(g, t, line)
  },
)
```

A move's own measured curve stands for the one `ease` name its examples give; for any other name, picked by the user, it uses
`part.enter(s)`. A move ends when its Part does (`part.on`).

**Ready means checked.** `npm run template:check -- <folder>` runs the reader below and the final check in every format the
card claims, looks at the Parts, the fonts' licences and stray files, then makes the clip and the still. How to make a
Template from a video: `docs/agents/template-from-video.md`. Both are for this repo, so neither is in the skill users get.

**One reader**: `skills/kapecut/read-template.mjs`, given the parsed card and the files' sizes, touching no disk and
importing nothing, so a checker runs the same rules with Node alone (as ADR 0009). Users add folders by hand, so nothing in
one is trusted: text is one plain line and cut, one bad field makes the whole Template bad, links and hidden files are
left out. A bad Template is skipped and named in the log with every reason; the rest show. `src/main/templates.ts` does the
disk side and takes the folder of Templates as an argument.

**The Style is `style/` in the Project**, a whole copy of the folder, so it goes where the Project goes and a later KapeCut
never changes a film's look.

- `style/style.md` is what makes it a Style. Without a card it has no name but still counts, as an Agent may write one.
- It is made under another name and renamed into place: no Agent reads half a Style.
- Anything already called `style` that is no Style, an empty folder included, is the user's: the copy is refused and says so.
- The Library shows it as one item. Its Scenes are not the film's: only the `project.json` at the Project's root is read.
- The Connect prompt names it, read from the disk at the click. How to follow it is in SKILL.md, not in the prompt.

**Changing the Style** (#83, `changeStyle`) is the same from the Templates tab and the style screen. The new Style is staged whole, the
old one is renamed `style-old`, the new one is renamed in, and only then does the old one go to the OS trash. A failure at any
step puts the old one back. It is trashed as `style-old`, so putting it back never meets the new one.

- An untouched Style is one that is byte for byte a Template KapeCut has now. Any other was edited, or cannot be told apart from
  one that was (no card, a link in it, a Template that a later KapeCut changed or dropped), so the user is asked first. No
  record of where it came from is kept: it would be one more file to trust, and the files answer it.
- The tab marks the Template with the name on the Style's card. A Style no Template has that name for is named above the wall.
- KapeCut redraws no Scene. A Scene that loads `style/motion.js` gets the new one at once, so it may look wrong or not draw until
  the Agent is done; the tab says so. The Restyle prompt has the Agent redraw the Scenes and keep words and times (SKILL.md,
  "Restyle a film"). It can be copied at any time, as nothing tells whether a film was restyled.

**Taking the Style out** (#119, `dropStyle`): "Let your AI pick" on the From scratch screen moves it to the OS trash as `style-old`, without a
question: the film has no Scene yet, and nothing is lost.

**A Style from the user's own video or picture** (#84, `src/main/reference.ts`). Many Agents cannot watch a video, so KapeCut makes
stills of it and the Agent writes the Style from those.

```
.kapecut/reference/
  reference.json              kind, size, length and each still with its time
  still-07-at-1.4s.jpg        up to 60 of a video, 960 px at most; a picture is one still-01.png
  style/                      the Agent's Style with one sample Scene, until the user says yes
```

- In `.kapecut/`, as that is already the hidden folder an Agent writes in: the Library lists none of it, no save there reloads a
  Scene, and its Scenes are not the film's. KapeCut's own writes there are marked (`markCopied`), so they are not Agent work.
- The user's file is only read: not copied, moved or changed. Its name is kept nowhere, as it may name its maker.
- What a file is comes from its first bytes, and ffmpeg is given that one reader. Left to guess, it would open other files that a
  playlist called `film.mp4` names. Limits: 10 minutes, 4 GB, 5 minutes of work; a stop or a failure leaves nothing.
- The video is looked at 10 times a second. Four tenths of the stills are spread evenly, the rest go where the picture changes.
- One reference at a time. The stills stay for as long as the user wants, as the Agent may look again; the next reference or
  "Remove the stills" sends the whole folder to the OS trash, a Style draft with it.

**The video to follow is another thing** (#115, ADR 0018): it is copied, whole, to `.kapecut/follow/`, because every Frame of it is measured and
that may go on after a restart. Its name is still kept nowhere in the Project. Not in `reference/`, which goes to the trash with each new reference.

**The Agent never touches `style/`.** It writes beside the stills, stops after one sample Scene, and the user sees that Scene play in
KapeCut. "Use this look" is the yes: KapeCut checks the draft with the one reader, then puts it in by the way of `changeStyle`,
question and trash included. Until then a film keeps its Style, so a sample nobody likes costs nothing and no Scene breaks.
Such a Style has all a Template has but `clip.mp4` and `still.jpg` (`MADE` in the reader), which come from an Export.
`check-style.mjs` in the skill runs the same reader for the Agent.

**A user's own Templates** (#85, `src/main/save-template.ts`) are folders of the same shape in `templates/` in app data: outside
every Project, and no update touches them. The page knows one as `own:<folder>`, so a shipped folder of the same name never
clashes, and only those can be renamed or deleted (to the OS trash). Two Templates never get one name, as the tab knows the
Style in use by it. A film keeps its copy, old name included, when its Template is renamed or deleted.

- **Files.** The Style's files go to the Template's root. The rest of the Project keeps its shape under `examples/`, so only paths
  into `style/` are rewritten (`style/motion.js` becomes `../motion.js`), in the copy. What a Scene uses is found in its text and
  in what its page has loaded. Sound and Notes never go. Pictures and footage are asked for one by one: the user's start unticked,
  a picture that is part of the Style starts ticked.
- **Proof.** The clip is drawn from the Template's own staged folder (`/saving/`), not from the film, so a Scene that needs its
  Project fails there and then, by name. A Project file the staged Scenes ask for and nobody left out stops the save.
- **Whole or not at all.** All of it is made in a hidden folder that no list shows, read by the one reader, then renamed. A failure,
  a Stop, a reload or a crash leaves no Template.
- A film with no guide or no motion helper cannot be saved: the window says which, and copies the Style prompt.
- One of them can be sent to somebody as one file, a pack: ADR 0029.

**Wispy in many Templates.** A Template must be whole by itself, so each that shows Wispy ships its own `wispy.js`, as with
`kc-parts.js`. The source is `resources/wispy/wispy.js`, outside what the installer packs; `npm run wispy:copy` copies it and a
unit test fails while a copy differs. Considered: one shared file beside the Templates (a copied Style would lose it).

**Who speaks.** A Template with a speaker is shown with KAPE, the pixel character, drawn from pictures in its own `kape/`: a stray
video is not allowed in a Template, and a person's face is not ours to ship. The user's own video goes in through `kcVideo`.

**Not in `skills/kapecut/`**: that folder is copied whole into `~/.claude/skills` and hashed at every launch. Dozens of clips
would weigh on both, and each new Template would call the user's copy outdated.

Considered: a list of Templates in the code (every new one a release change in two places); drawing the tiles from the
example Scenes live (sixty pages in one window, and a broken one could take the wall down); a `style` entry in
`project.json` (there is none yet when a Style is picked, and the Agent writes that file); replacing an older Style on a new
pick without a look at it (it may hold the user's edits: see below); the old Style in the trash as soon as a reference is dropped
(nothing to go back to when the sample is wrong); the stills in the OS temp folder (some Agents may read only the Project).
