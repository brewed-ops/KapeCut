# 0044 KapeCut shows what it needs, and tries it, before a film is begun

**Why.** KapeCut fetched its video tools without a word while the user went on (ADR 0020). When they were there and did not work, the first thing to fail was the user's own video, and
KapeCut said that the video was the trouble. A list of names, or a program that starts, does not prove that it reads a video on this computer.

**What it does** (`src/main/getting-ready.ts`, `src/renderer/ready/`). At the start of KapeCut, not of a film:

1. The video tools are fetched, with how far that is.
2. They read a video of one second, 1080 x 1920 with sound (`resources/check/sample.mp4`), through the same code that studies a video to follow. Then they encode it, as Export does.
3. What passed is kept in `ready.json` in app data, with the system and the version of the tools. The next start tries nothing. Another system or other tools are tried again.

**KapeCut's own tools come first now.** The user's own ffmpeg is another one on each computer, which nobody can test. So KapeCut fetches its build also where there is one, once. Only when that
cannot be had is the user's own tried, and used if it reads the sample. This changes ADR 0020, where the user's own came first.

**The window** opens by itself on the first start, and later only when something does not work, never over a film. Who had films before the version that brought this does not see it while all works.
The user can look around meanwhile. New project, Open folder and a film on Home open it again until all is done. The AI is named there and holds nothing back, as a film can be made by hand.
Captions are not in it: they are some 580 MB that not everybody needs.

**It locks nobody out.** The test can be wrong, by a virus scanner that takes minutes. So where something did not work there is Go on anyway, until KapeCut closes. Copy details gives the system, the
tools and ffmpeg's last words, without a name, folder or file of the user's.

Where KapeCut has no build of its own (Linux) the Setup window asks as before. The tests and shots set `KAPECUT_READY=1`, which a packaged app ignores.

Considered: asking the user to install ffmpeg (most cannot, ADR 0020); the tools inside the installer (ADR 0020).
