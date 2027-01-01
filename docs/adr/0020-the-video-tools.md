# 0020 KapeCut fetches ffmpeg itself, one fixed build checked by its hash

**Why.** Clips, Export and the study of a video need ffmpeg and ffprobe. Until now the Setup window asked the user to install them in a
terminal. Most people who want a video cannot do that (#110, #121).

**Since ADR 0044** KapeCut fetches its build also where the user has an ffmpeg, and uses the user's own only when that cannot be had.

**What it does** (`src/main/video-tools.ts`). On each launch KapeCut looks for the user's own ffmpeg. It is used when it is 4.4 or newer
and has every encoder, decoder and filter in `NEEDS`. Else, once a Project opens, KapeCut fetches one build into `video-tools` in its app
data folder and puts that folder first on the PATH of its own process. The programs it starts, an Agent's Run too, get that PATH. Nothing
outside KapeCut changes: no administrator, no Homebrew, no PATH of the user's.

A list of names does not prove that a program works. When the user's own ffmpeg cannot read a video to study, KapeCut fetches its build and
tries once more (`instead`). Once that build is in the folder it is used from then on, also after the next launch. Without internet the
user's own stays in use.

**Which build.** jellyfin-ffmpeg 8.1.4-1, "portable", "gpl", from the Jellyfin project's GitHub releases (read on 2026-12-29).

| | Bytes to fetch | On disk |
|---|---|---|
| Mac, Apple chip | 33,180,796 | 115 MB |
| Mac, Intel | 38,470,812 | 159 MB |
| Windows x64 | 69,315,198 | 188 MB |

One maker for all three, so one version, one licence and one place for the source; a project with many users of its own; old releases stay
up. ffmpeg.org itself ships source only and names others for programs: evermeet.cx (Intel Macs only), gyan.dev and BtbN (Windows only, and
BtbN removes old builds). One person's server is too little for this many users. Linux has no build here: KapeCut is not shipped for it, and the
Setup window asks for ffmpeg there as before.

**Safety.** The size and SHA-256 of each archive are in the code, and those of both programs in it. The order is: fetch into a temp folder
beside the final one, check the archive, unpack two names and nothing else with the system's own `tar`, check each program, start each once,
rename the folder into place. Nothing with a wrong hash is ever unpacked or started. Both programs are hashed again on every launch, and one
that changed is thrown away and fetched again. Stop, a full disk and quitting remove the temp folder; what a killed KapeCut left goes at the
next try. When the computer refuses to start them, KapeCut says so and keeps nothing. It never asks the user to switch a protection off.

**When an address dies.** Each build has two: GitHub, then repo.jellyfin.org. When neither has the file, KapeCut says that the tools did
not come through and names the newest KapeCut, which can carry a new address. An address of our own is one more line in `addresses`, with the
same hash. We have none now: handing the file out ourselves makes us answer for offering its source as well.

**Licence.** The build is under the GPL, version 3 or later, because of libx264 and libx265. KapeCut does not hold it, link to it or change it:
it starts it as a separate program, over a command line. `resources/licences` has the licence text and says which build it is, where it is from and
where its source is. Both files are put beside the programs, and Settings > Setup has a line with both links. A person has to
confirm this reading before a release; it is not legal advice.

**Waiting.** Only what needs the tools waits: a clip, the study of a video, Export, a Template's clip, a Start for a film with clips. Each says so and goes on by itself. In main that
is `await tools.ready(signal)`, on the page `waitTools`. Trouble does not end a wait, as the user can try again.

**No browser is fetched.** KapeCut has its own. Only `check-scenes.mjs`, which an Agent runs, uses Chrome or Edge, so a missing one is named in
Setup and holds nothing back.

**A newer version.** Change `VERSION`, sizes and hashes in `SOURCES`, `FFMPEG.txt` and this file. Take the hashes from a file you fetched and
compare the archive's with the one GitHub shows. FFmpeg gets security fixes, and a fetched build only changes with a new KapeCut: look at each release.

Considered: ffmpeg inside the installer (every update would carry it, and KapeCut would hand out a GPL program itself); an LGPL build (no
libx264, which Export needs); the newest build at launch (nothing to check a hash against).
