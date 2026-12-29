# 0023 Captions: Whisper on the user's own computer, and KapeCut's own Parts over the Scene

**Why.** What somebody says in their clips should stand on screen (#110, #120). It has to work without an account, a service or a terminal,
in English, Tagalog and both in one sentence, and the words have to stay with the voice whatever is done on the Timeline.

## Which engine and model

Tried on 2026-12-29. The voices: FLEURS (Google, CC BY 4.0), real people reading Filipino and English, also with noise laid under them; sentences
of the Mac's own synthesizer, whose word places are known exactly; and silence, noise, music and claps. No recording of a user was used.

| Engine, model | Licence | To fetch | A minute of speech takes (Apple M5) | Filipino, words wrong | English | Word starts within 0.15 s |
|---|---|---|---|---|---|---|
| sherpa-onnx 2.0.4, Omnilingual CTC 300M int8 | Apache-2.0 | 292 MB | 4 s, processor | 23% | 12% | 213 of 214 |
| whisper.cpp, base q5_1 | MIT | 60 MB | 6 s, processor | 49% | 7% | 98 of 204 |
| whisper.cpp, small q5_1 | MIT | 190 MB | not measured | 28% | 14% | 72 of 124 |
| **whisper.cpp, large-v3-turbo q5_0** | MIT | 584 MB with engine and detector, 588 on Windows | 9 to 15 s, graphics; about 40 s, processor | **7 to 9%** | 8 to 12% | 229 of 230, by our own reading of its times (below) |

The lists were not the same length for every row, so a few percent between two rows mean nothing. The large one is chosen although it is the
largest: a caption with a wrong word in every fourth place is work for the user and not a help, and small ones make up Tagalog for English. Omnilingual has the best
times but writes without capitals or full stops and misspells names. Not taken: a Taglish model that runs in Python only; models whose data is
for non-commercial use; ffmpeg's own Whisper filter, which neither our build nor most users' have; Mac or Windows speech services, which
differ by system and may send sound away.

**The engine** is whisper.cpp, in a process of its own. On a Mac as `@fugood/whisper.node` 1.2.0-rc.3 builds it, one file for each kind of processor. A
pre-release, because the last full release cannot say when a word was said. **On Windows its makers' own programs**, release b5907 (`src/main/speech/programs.ts`):
the Windows file of whisper.node leaves out the processor's fast instructions (AVX) and took nine minutes for a clip of 10 s, against 43 s now. The
programs bring a file for every kind of processor and pick one. They need four files of Microsoft's that a new Windows lacks, which are put beside them, so nobody
installs anything. Sound goes in and words come out through pipes, never as a file. All of it comes file by file from npm packages that hold the makers' own bytes,
as fetching their zip would need unpacking; jsDelivr gives no `.exe`, so those two have one address.

**A slower computer.** On an Intel Mac from 2018 (i7-8700B, 4 threads) a minute of speech took 193 s, and a clip of 10 s nearly a minute: Whisper works
through 30 s at a time, however short the sound. 83 of 86 words were those of the Apple Mac, all 83 within 0.15 s of it. On Windows (a rented
machine with 4 threads of an AMD EPYC server processor, no graphics) a minute took 177 s and a clip of 10 s 43 s. 82 of 87 words were those of the Apple Mac, 81
of them within 0.15 s of it; the rest differ in a capital, a comma or a spelling. The packaged app was run with the real download on both: a talk of 24 s was heard in
103 s on that Windows machine, and in under 20 s on the Apple Mac.
So it runs in the background, below the priority of everything else, on 4 threads at most, and nothing waits for it for more than a minute. The
graphics chip is used on Apple's own only: elsewhere it is not proven. Memory: 0.8 to 1.4 GB while it listens, none after.

**English and Tagalog mixed**, as it is: whole sentences in turn, two real voices in one recording: 5% wrong. Both inside one sentence, put together from two
synthetic voices: 19%. Taglish read by one Indonesian synthetic voice, as a Mac has no Filipino one: 42%, with spellings like "mak mesej". No open recording
of a real person speaking Taglish was found. So that is **not proven**; the user can correct every word.

## What we do around it (`src/main/speech`)

- **Times.** Whisper's time of a token (DTW) is where it ends, some 60 ms early. A word begins where the one before it ended, and after a pause with the sound.
  The 60 ms were set on part of the sentences they were then checked with.
  By eye on spectrograms of 8 real recordings, about 75 words: one was clearly out ("The", 0.18 s), and two clips lost their first words, which `louder` put right.
- **Quiet voices** are made louder first (`louder`): the detector passed over them.
- **What it passes over.** After a start in one language Whisper leaves out what follows in another. Speech of 0.9 s or more without a word is heard once more alone.
- **Nothing for no speech.** Silero's detector first; silence, noise, hum, chords and claps gave no word.
- **Not done:** letting it look at less than 30 s (`audioCtx`). Four times as quick, but it says things over and over: Filipino went from 9% to 32% wrong.

## Fetching

As ADR 0020 (`src/main/fetched.ts`, now shared): fixed files, each with its size and SHA-256, fetched beside their place and moved in last. New: half a file stays
after a stop or a lost connection, and the next try goes on there. The size is said before: in the question's Yes, or in the line under
the header when a film asks for captions later. The engine and the detector are hashed at every launch, the model by its size only, as reading it takes seconds.
Everything is MIT but for Microsoft's four files, which its terms let a program bring along, and listed in `resources/licences/speech/SPEECH.txt`, which goes beside the files, and in Settings > Setup. The engine has two addresses, the model one
(Hugging Face, at a fixed commit): an address of our own would be one more line.

## Asked, once per Project

- **A question with two equal answers**, "Captions from what you say?", and nothing chosen beforehand: some 580 MB is the user's to decide. It comes with the first clip that has a
  voice, or the first sound that is one (below). Still open at Study or Start, it is asked in the row of that button, which then goes on by itself. Without either nobody is asked.
- **The answer is `captions` in the brief** (ADR 0018), absent until then. Yes fetches at once. No fetches nothing and is not spoken of again.
- **Stop is a No that is kept**, so going on after a restart fetches nothing; until KapeCut closes the line offers it once more. In a film that is made it also takes `captions` out of
  `project.json`, unless some are on screen already. Closing KapeCut is no answer: the next launch goes on.
- **Later** the user asks for captions through Ask for a change: the line under the header then says the size, and nothing is fetched before **Get it**.

## In the film

- What was heard is in `.kapecut/words.json`, by voice file, with times of that file. KapeCut writes it; the AI gets it as `says` in `clips.json`, as data.
- **Never stored as captions.** `skills/kapecut/captions.mjs` works the lines out from the words and the `audio` entries, in Scene time. For one with a `scene` (ADR 0017) a cut,
  a move, a Strip or a clip used twice need no rule of their own.
- **They are Parts** that KapeCut adds to a Scene through `kc-parts.js`, which also draws them, last. A line's id is made of its clip and its first word's time, so a corrected word
  is an entry in `edits.json` like any hand edit and stays through a trim. Only Scenes that use `kcParts` can have them.
- **Where.** Two rows at most, in what the Platforms leave free; low, and at the top of it when the Scene has words of its own there. A face is not found by KapeCut:
  the AI, which sees the pictures, can give another place.
- **On or off, and the look**: `captions` in `project.json`. The plate lets a little of the picture through, and words that would read at less than 4.5 to 1 on it over any picture are made black or white.

## A recording is a voice too

A user who talks into a phone and adds the sound file got a film without captions and without a word about it: only the sound of a clip was a voice.

- **One idea of a voice.** A sound in `files` of `footage.json` has `voice`, `true` or `false`. `readVoices` gives the voices of clips and those sounds as one list, and the
  question, the hearing, `clips.json` and the captions all go by it.
- **The first guess is made here**, without the speech files (`src/main/voice-or-music.ts`), from the first 45 s: a voice has a pitch in much of its sound, that pitch glides, and its
  loudness has no steady beat. A word in the name moves the limits a little. Measured: 23 of 23 files of the Mac's own synthesizer (17 voices, and fast, slow, short and noisy ones) and 14 of 14 made
  pieces of music were right; the limits were set on these. Of 252 recorded loops it had not seen, 249 were music. **Not tried:** a real person's recording, singing, and a voice with music under it.
- **The user's word wins for good**: the files box and the Library say what each sound is, and one click makes it the other. A sound said to be music loses its words.
- **Another file under the same name** is heard again: its size and time are looked at, and its SHA-256 when only the time is another.
- **Without a `scene` a recording lies over the film**, so its captions depend on what each Strip shows: `captionParts` takes the Strips and turns Project time into Scene time, speed and all. A word is
  in the Scene its middle falls in; right on a cut, in the one that starts there.
- **Where it gives none**: on a hold, as no Scene time passes there, and in a Scene whose same moments the film shows twice, as the voice says other words each time and a Scene has one caption at a time.
- **Asked for and not there** is said in one line: No to the download, no voice in the files, or nobody speaks. The AI reads the same in `captions` of `clips.json`.

Considered: every recording cut into pieces that name their Scene. The Timeline would show one voice as many sounds, and a cut in the middle of a word would be heard.
Considered: listening to every sound to find out. It needs the download the user has not agreed to yet.
Considered: captions written into each Scene by the AI. They would be its guess of what was said, and every trim would leave them behind.
Considered: a layer over the whole film. The user could not touch it like the rest, and Export, the grid and the AI's look would each need to know of it.
