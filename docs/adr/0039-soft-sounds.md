# 0039 Soft sounds: the AI says what happens, KapeCut makes the sound and places it

**Why.** A film the AI makes from scratch was silent. The user wants small, quiet sounds in it without asking for them, and the same quality with every AI.

**The AI names a beat, and nothing more.** Scenes already mark their beats in `window.EVENTS`. A beat now may have a `kind`: `tick`, `pop`, `tap`, `slide`, `typing`, `bell` or
`end`. Which sound, when exactly, how loud and whether there is room for it is KapeCut's (`src/main/soft-sounds/place.ts`), so it takes a few words of the AI's usage and no judgement of what it cannot hear.
A beat without a kind is a light tap.

**The sounds are worked out by code** (`make.ts`): sines and filtered noise, one to three ways for each kind, all notes of C major. No recording, no pack, no service. The same bytes every
time; a test holds their hash. A film gets only the files it uses, in `soft-sounds/`.

- Never an impact, a riser, a whoosh, a glitch or anything deep. A move of the camera is silent: a second of noise that swells and goes is a whoosh, however soft. Energy under 120 Hz is at least 40 dB below the rest of each sound; peaks are under -10 dBFS.
- One a second at most and never two at once. Of two beats too near each other the one that matters more has its sound. Beside a voice or music they play at half.

**They go in at the end of a Run**, after KapeCut's last look at the film: only then are the beats and the length of every Scene known. That is one step of Undo. A later change by the AI
places them anew.

**A sound is an Audio file that names its Scene**, as a clip's voice is, so it moves and goes with its clip. Two things are not as with a voice: it rings out over a cut and is the same at any
speed, and the user can move it. Let go over another clip, it goes with that one.

**What the user did by hand stays.** `.kapecut/film/soft-sounds.json` has each entry as KapeCut wrote it. While `audio` holds that very entry it is KapeCut's to place again. When it does
not, the user moved, changed or took out that sound, and its beat gets none any more. With all of them gone or muted, none is added.

**On for a new film, off for every other.** The new Project's screen writes `sounds` in the brief as the user goes on. A brief without it is from before, and that film stays silent until the
user asks for sounds in words. An AI program the user runs themselves (Connect) gets none: KapeCut does not see when it is done.

Considered: the AI writes the entries (each AI would place and level them in its own way, and it cannot hear); sound packs or a sound service (licences, a download, an account); sounds
mixed in only at the Export (the user could not see, move or mute one).
