# KapeCut

**A motion design and video editor made for Claude Code.** You describe the video; Claude Code writes every Scene as
code; you review it, change it by hand or point at what to change, and export an MP4. No AI image or video model.

![KapeCut with a three-Scene promo open: the Scenes grid, the viewer on the product shot, the Timeline with a sound effect lane, and the Notes Claude is working through](docs/images/kapecut.png)

[![Demo film: KapeCut floats in a dark studio while Claude Code writes the Scenes of a UGC ad and a 3D lamp ad, then exports the MP4](docs/media/kapecut-demo-poster.jpg)](docs/media/kapecut-demo.mp4)

Watch the [demo film](docs/media/kapecut-demo.mp4) (77 s, with sound).

## How it helps

Claude Code can already write animation as code. Without KapeCut, though, you can't see a frame of it, point at a
spot to fix, or get an MP4 out. KapeCut supplies those parts:

- **Brief in, video out.** Drop a brief, a logo, fonts and a voiceover into a folder and ask Claude Code for "a KapeCut
  video from this brief". The bundled skill plans the shots and writes one HTML canvas page per Scene for 9:16, 16:9
  or 1:1.
- **See every Frame.** KapeCut plays the real Scene pages with your audio, frame-accurately. It reloads a Scene the
  moment Claude saves it, so you watch the fix land.
- **Point instead of describe.** Pause, press **N** and click the spot, draw a path with **P**, or mark a span on the
  Timeline. Then **Copy Prompt** and paste it into Claude Code. Claude reads each Note's Frame and position, fixes the
  Scene, checks it with a still and ticks the Note off while you watch.
- **Adjust it by hand.** On the Timeline, trim, split, roll, slip and slide Scenes, change their speed, hold a Frame, join
  two with a fade; cut, fade and mix the sound. Move, trim and size the Parts inside a Scene, change their words and
  colours, or give them a path. Undo takes any of it back, and Claude Code keeps what you set. Every key is in
  **Crew > Keys**.
- **Export without a render farm.** MP4 (H.264) at 720p, 1080p, 1440p or 4K. The same code that draws the preview
  draws the export, so what you approved is what you get.
- **Yours to edit.** A Project is a plain folder: `project.json`, the Scene pages, your files and `notes.json`. Open it
  in any editor, put it in git, hand it to someone else.

Good for short-form ads, explainers, kinetic type, product promos and social cut-downs: anything where you'd rather
direct than draw every move yourself.

## Install

KapeCut is free. It runs on Windows 10 or 11 and on Macs, Intel or Apple silicon: the one Mac download runs on both.

### Mac

KapeCut installs on a Mac with one line in Terminal. It is not signed by Apple, so a downloaded copy gets blocked by
macOS; the Terminal line skips that block ([see what it runs](scripts/install-mac.sh)).

1. Open **Terminal**: press **Command + Space**, type `Terminal`, press **Return**.
2. Copy this line, paste it into Terminal (**Command + V**) and press **Return**:

   ```sh
   curl -fsSL https://kapecut.brewedops.cloud/install.sh | bash
   ```

3. Wait while it downloads (about 220 MB). When Terminal says **KapeCut is in /Applications.**, KapeCut opens by
   itself. You can close Terminal.
4. Next time, open KapeCut from **Applications** or Launchpad like any app.

To update, run the same line again. It closes KapeCut, replaces it with the newest version and opens it.

### Windows

1. Open the [latest release](https://github.com/brewed-ops/KapeCut/releases/latest) and, under **Assets**, click
   **KapeCut-Setup-&lt;version&gt;.exe** to download it.
2. Open the downloaded file.
3. If Windows shows **Windows protected your PC**, click **More info**, then **Run anyway**. It asks because the
   installer is not signed yet.
4. Follow the installer (you can keep the suggested folder) and click **Finish**. KapeCut opens.
5. Next time, open KapeCut from the Start menu.

To update, open **Settings > Updates** in KapeCut and click **Check for updates**, then **Update**, then **Restart**.

### First launch (both)

Clips and Export need the video tools (FFmpeg). If your computer has none, KapeCut gets them by
itself when you open a Project, 33 to 69 MB, and shows a line under the header until they are there. You can go on
meanwhile. Without internet it says so: click **Try again** when you are back online.

Captions from what you say in your clips need one more download, almost 600 MB. KapeCut asks you
first, and gets nothing when you say no. It listens on your computer: your voice goes nowhere.

Your films are written by an Agent: Claude Code, Codex, OpenCode, Gemini CLI, Grok CLI or Cursor Agent. It can wait: without one
you can still start a Project. **Settings > Setup** lists everything KapeCut looks for.

## Run from source

Needs:

- Node 24, or 26 and newer (`npm ci` stops on any other: vitest skips Node 25)
- ffmpeg 4.4 or newer on your PATH, with ffprobe, for the tests. The app itself fetches them when they are missing (not on Linux)
- an Agent on your PATH that writes the Scenes: [Claude Code](https://claude.com/claude-code) (suggested), Codex,
  OpenCode, Gemini CLI, Grok CLI or Cursor Agent
- optional, for Claude Code: the KapeCut skill in `~/.claude/skills/kapecut` (KapeCut installs it for you, see below)
- optional: Chrome or Edge (the Agent checks each Scene with a still from it; Windows ships with Edge)

```sh
npm ci
npm run dev
```

KapeCut checks all of these on every launch. On Linux, while ffmpeg is missing, the Setup window stands in for the editor and
nothing opens. It shows the install command for your OS with Copy and Run buttons (Run opens a visible terminal
running that row's fixed command, never anything typed in the page) and an **Install skill** button. With an Agent
found, **Copy Prompt** copies one prompt that has it run the other install commands. Install what is missing, then press **Re-check**. Settings lists the same checks.

File > New project makes a folder in `KapeCut` in your videos folder and asks where you will post the video, its size and how you want to start. Open a Project folder with File > Open folder, or drop the folder on the window. `examples/` holds two. Drop any other file on the window to copy it into the open Project: it shows in the Library, and audio files drag from there onto the Timeline.

## The KapeCut skill

`skills/kapecut/` holds the KapeCut instructions, written as a [Claude Code](https://claude.com/claude-code) skill, that turn a folder with a brief and
references into a Project: it asks the format (9:16, 16:9 or 1:1), writes `project.json` and one page per Scene
from the 2D canvas starter (`skills/kapecut/starter-2d.html`), and checks every Scene with a still before handing over.

Any Agent that reads and writes files can follow them: KapeCut ships the folder, and **Connect your agent** and
**Copy Prompt** copy prompts that open with its path ([ADR 0008](docs/adr/0008-any-agent-via-prompt-pointer.md)).

`skills/templates/` holds the Templates of the style screen, one folder each: a guide, example Scenes and a clip. Adding a
folder adds a Template ([ADR 0011](docs/adr/0011-templates-and-style.md)).

For Claude Code, the Setup window also installs it into `~/.claude/skills/kapecut` (**Install skill**), and offers **Update skill** whenever
your copy differs from this checkout's, by a hash of every file. Update asks first, since it replaces the whole folder.

Then, in Claude Code, in a folder holding your `brief.md` and references: "make a KapeCut video from this brief".
Open that folder in KapeCut when Claude is done.

Pin Notes on the Frames you want changed, then tell Claude "fix the Notes". It fixes the Scenes, checks each fix with
a still and sets the Notes done (`skills/kapecut/mark-done.mjs`, needs Node 18 or later); KapeCut reloads the Scenes
and turns each fixed Note into a check while you watch.

The Scene contract every page follows is [ADR 0001](docs/adr/0001-scene-contract.md).

## Test

```sh
npm run typecheck
npm test
npm run e2e
npm run dist   # this OS's installer into release/
```

e2e and shots keep the KapeCut window see-through, click-through and unfocused; `KAPECUT_HIDDEN=0 npm run e2e` shows it for debugging.

## License

MIT, except the icons in `src/renderer/icons.ts` (Jiggicons, licensed for KapeCut only). FFmpeg, which KapeCut fetches and runs as a
separate program, is under the GNU GPL ([ADR 0020](docs/adr/0020-the-video-tools.md)). See [LICENSE](LICENSE).
