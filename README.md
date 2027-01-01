# KapeCut

**A video editor where your own AI makes the film.** You say what your video is about, or drop in a video you like.
Your AI (ChatGPT, Claude or another, with your own account) builds it part by part while you watch. You ask for changes in plain
words, move things by hand, and export an MP4. No AI image or video model: every picture is drawn by code.

[![Moving preview: in the KapeCut window, dozens of small named arrows carry clips onto the Timeline and pictures into the viewer, until the finished film bursts out over the whole window](docs/media/kapecut-replay.webp)](docs/media/kapecut-replay.mp4)

**This is the Replay build.** When your film is done, KapeCut can show you how it came together: small arrows with names carry the
clips, words and lights to their places in about ten seconds, and then your film plays over the whole window. Press **Replay build**
above the Timeline, or the **R** key. Click the moving picture for the [whole film with sound](docs/media/kapecut-replay.mp4).

![The KapeCut window in the middle of a Replay build: the Library on the left, the film in the middle, its code on the right, and the Timeline below filling up with coloured clips](docs/images/kapecut.png)

New here? Watch the [step by step tutorial](https://www.youtube.com/watch?v=CmYvDHsDICc) (in Taglish, 15 minutes): from the install to your first film. A few buttons have changed since it was filmed.

## How it works

1. **File > New project.** Say where you will post it. KapeCut sets the size, and **Safe zone** beside the picture shows what that app leaves free.
2. **Pick how to begin.**
   - **Follow a video**: drop in a video you like, and your own files. KapeCut measures its cuts, moves and colours, your
     AI describes what happens, and your film takes its pace and look. Nothing of that video goes into yours.
   - **From scratch**: say in your own words what it is about. Name your website, and your AI takes your real logo, photos and facts
     from it. Pick a look, or let your AI pick.
   - **Your files**, for both: photos, a logo, music, clips, fonts. Drop them in, a whole folder too, or add them later in the
     Library. Your AI uses them as they are.
   - **A voice**, for both: none, your own recording, or a voice of your ElevenLabs account, your own copied one too. Your AI writes
     the lines, KapeCut has them spoken and sets each Scene to them, with captions. It is remembered for your next film.
   - **A skill**, for both, and later in the box under the picture: directions for your AI in a folder with a `SKILL.md`, such as a
     look or a way to tell a story. **Add a skill** takes one from your computer, a file or a drop. Add only ones from people you trust.
3. **Captions**, if you talk in your clips or in a voice recording. KapeCut asks once.
4. **Start.** The AI that will do the work is named beside it, and **Change** takes the other one. The first time you sign in on its maker's page. KapeCut never sees your password.
5. **Watch it being built.** Each part shows up as soon as it is done. KapeCut then checks the film and has your AI put
   right what is wrong.
6. **Ask for a change** in the box under the picture, or press **N**, click the spot and write a Note there.
7. **Move things by hand.** On the Timeline, trim, split, roll, slip and slide Scenes, change their speed, hold a Frame,
   join two with a fade; cut, fade and mix the sound. **Effects**, beside the Library, has 21 transitions, 22 effects and 14
   colour looks to press or drag onto the film. Move, trim and size the Parts inside a Scene, change their words and
   colours. Undo takes any of it back, and your AI keeps what you set. Every key is in **Crew > Keys**.
8. **Export** an MP4 (H.264) at 720p, 1080p, 1440p or 4K. The same code that draws the preview draws the export.

**Give a look to somebody:** save your film's look with **File > Save as Template**, pick it under **Templates** and press **Share**. That
makes one file, a pack. They drop it on their KapeCut, or press **Install a pack** under the Templates. A pack holds code and directions for
your AI, so install packs only from people you trust.

**Crew > Guide** says the same inside KapeCut. A Project is a plain folder: open it in any editor, put it in git, hand it
to someone else.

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

3. Wait while it downloads (about 250 MB). When Terminal says **KapeCut is in /Applications.**, KapeCut opens by
   itself. You can close Terminal.
4. Next time, open KapeCut from **Applications** or Launchpad like any app.

To update, click **Update now** when KapeCut says that a new version is out, then **Restart to update**. **Settings > Updates** has the same.
Your film stays as it is. Up to 0.1.1, or when that does not work, run the line above again: it closes KapeCut, replaces it with the newest version and opens it.

### Windows

1. Open the [latest release](https://github.com/brewed-ops/KapeCut/releases/latest) and, under **Assets**, click
   **KapeCut-Setup-&lt;version&gt;.exe** to download it.
2. Open the downloaded file.
3. If Windows shows **Windows protected your PC**, click **More info**, then **Run anyway**. It asks because the
   installer is not signed yet.
4. Follow the installer (you can keep the suggested folder) and click **Finish**. KapeCut opens.
5. Next time, open KapeCut from the Start menu.

To update, click **Update now** when KapeCut says that a new version is out, then **Restart to update**. **Settings > Updates** has the same.

**What's new**, at the top of the window, lists every version and what it brought ([the same list](CHANGELOG.md)).

### First launch (both)

Clips and Export need the video tools (FFmpeg). If your computer has none, KapeCut gets them by
itself when you open a Project, 33 to 69 MB, and shows a line under the header until they are there. You can go on
meanwhile. Without internet it says so: click **Try again** when you are back online.

Captions from what you say in your clips and voice recordings need one more download, almost 600 MB. KapeCut asks you
first, and gets nothing when you say no. It listens on your computer, so the sound stays there. Your AI gets
the words as text, still pictures from your clips, and your photos and logo. It can also look things up on the web.

Your film is made by your own AI. You pick it when you first press **Start**:

- **ChatGPT, Claude** and **Google Antigravity**: KapeCut gets what it needs from the maker and opens the sign-in page. Claude needs a paid
  plan; with ChatGPT a free account may be enough. What your AI does counts towards your plan. Google decides what is allowed with a Google account,
  and may use what you send to improve its products. What you set up in Google's Antigravity yourself (hooks, servers, rules) stays out of KapeCut.
- **Use an API key**: DeepSeek, Gemini, Qwen, OpenRouter, Grok, or any other service that speaks the same language as OpenAI's chat completions, also one on
  your own computer, like Ollama or LM Studio. You paste a key that you make on their website, and most are paid per use. Gemini has some free use, in which
  Google may use what you send to improve its products. You type the key in a window of its own, which no film can read. It is kept encrypted by your system and goes to that service only. Where the
  system cannot do that, KapeCut forgets it when you close it. Not every model sees pictures: KapeCut says so before you start.

A film with a voice that KapeCut has made for you needs an account at ElevenLabs, whose plan it uses. KapeCut says how many characters a film takes before it
uses them, and never pays twice for a line that has not changed. To hear your own voice, make a copy of it on their site: only of your own, or with permission.
Your key is kept as above, and the lines of the film go to ElevenLabs. **Sound > Voice...** has a finished film spoken ([the details](docs/adr/0030-a-films-voice.md)).

When one is used up, the next one can finish the film: turn it on and put them in order in **Settings > General** ([the details](docs/adr/0042-the-next-ai-goes-on.md)).

The name beside **Start** and **Ask** says which one is in use, as **Settings > General** does, **Settings > Setup** lists everything KapeCut looks for.

When KapeCut starts your AI, Claude, Google, and ChatGPT on a Mac, can read the Project and what they need to work, but not the rest of your home
folder. An AI with your API key gets files of the Project and KapeCut's instructions only, and runs no programs. ChatGPT on Windows, or through a Codex older than 0.138, can read every file you can, so open only Projects from people you trust
([the details](docs/adr/0024-what-a-project-and-the-ai-may-reach.md#what-the-ai-may-read)).

## Run from source

Needs:

- Node 24, or 26 and newer (`npm ci` stops on any other: vitest skips Node 25)
- ffmpeg 4.4 or newer on your PATH, with ffprobe, for the tests. The app itself fetches them when they are missing (not on Linux)
- an AI: KapeCut starts [Claude Code](https://claude.com/claude-code), Codex or (not on Linux) Google's Antigravity CLI itself, and installs it on the
  first Start, or works with [your API key](docs/adr/0028-an-ai-by-api-key-and-google.md). Others
  (OpenCode, Gemini CLI, Grok CLI, Cursor Agent) work as [your own AI program](#use-your-own-ai-program)
- optional, for Claude Code: the KapeCut skill in `~/.claude/skills/kapecut` (KapeCut installs it for you, see below)
- optional: Chrome or Edge (an AI program you start yourself checks each Scene with a still from it; Windows ships with Edge)

```sh
npm ci
npm run dev
```

KapeCut checks all of these on every launch. On Linux, while ffmpeg is missing, the Setup window stands in for the editor and
nothing opens. It shows the install command for your OS with Copy and Run buttons (Run opens a visible terminal
running that row's fixed command, never anything typed in the page) and an **Install skill** button. With an Agent
found, **Copy Prompt** copies one prompt that has it run the other install commands. Install what is missing, then press **Re-check**. Settings lists the same checks.

File > New project makes a folder in `KapeCut` in your videos folder and asks where you will post the video, its size and how you want to start. Open a Project folder with File > Open folder, or drop the folder on the window. `examples/` holds two. Drop your files on the window, or press + in the Library, to add them to the open Project: photos, a logo, music, clips and fonts. They show in the Library, and sounds drag from there onto the Timeline. SVG drawings become PNGs, and a GIF shows its first picture.

## Use your own AI program

For who already works with Claude Code, Codex, OpenCode, Gemini CLI, Grok CLI or Cursor Agent and wants to stay in it: on the
first screen of a new Project choose **Use my own AI program**. KapeCut then gives you texts to copy instead of running an AI
itself: **Connect my AI program** under the Stage and in the Crew menu, **Copy Prompt** under Notes, and more in the Scene menu.

## The KapeCut skill

`skills/kapecut/` holds the KapeCut instructions, written as a [Claude Code](https://claude.com/claude-code) skill, that turn a folder with a brief and
references into a Project: it asks the format (9:16, 16:9 or 1:1), writes `project.json` and one page per Scene
from the 2D canvas starter (`skills/kapecut/starter-2d.html`), and checks every Scene with a still before handing over.

Any Agent that reads and writes files can follow them: KapeCut ships the folder, and **Connect my AI program** and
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

Want to help? [CONTRIBUTING.md](CONTRIBUTING.md) says how. A security hole goes [here](SECURITY.md), in private.

## License

KapeCut is free, and its code is open for anyone to read and change. **You may not sell it.**

| You may | You may not |
|---|---|
| Use it for anything, paid client work included | Sell KapeCut |
| Sell the videos you make with it | Sell your changed version of it |
| Change it, and share your version for free | Sell a service that is mostly KapeCut |

These are the MIT License with the [Commons Clause](https://commonsclause.com/), so KapeCut is "source available".
Versions 0.0.5 and older stay under the MIT License alone. The icons in `src/renderer/icons.ts` (Jiggicons) are
licensed for KapeCut only, and the characters Wispy and KAPE belong to BrewedOps. FFmpeg, which KapeCut fetches and runs as a
separate program, is under the GNU GPL ([ADR 0020](docs/adr/0020-the-video-tools.md)). The terms that count are in [LICENSE](LICENSE).
