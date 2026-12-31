# 0040 The pauses in a voice: one rule, and the speech detector alone

**Why.** Somebody who films themselves takes out every pause by hand (#133). To do that for them KapeCut must know where they speak. Captions know it (ADR 0023), but
need over 580 MB. The pauses must be found with 10 to 13 MB, and better when the words are known.

## What the button calls (#135)

1. `kapecut.pauses.find(file, agreed?)`, with `kapecut` from `src/renderer/bridge.ts`: where somebody speaks in a voice of the open Project, by its file (`footage/clip.voice.flac`). It answers
   - `{ needs }`: so many MB have to be fetched first. Nothing was. Say the size, and with the user's Yes call it again with `agreed` true;
   - `{ speech, words, length }`: seconds of the clip. `words` are those of `.kapecut/words.json`, empty when nobody listened for captions;
   - `null`: stopped, or another voice was asked for. It throws a sentence for the user when it cannot be done.
2. `findPauses({ speech, words, length, shortest, stays })` of `src/renderer/pauses/pauses.ts`, which is `skills/kapecut/pauses.mjs`: `{ pauses: [{ from, to }] }`, what to cut
   out. With none there is `why`, and `WHY[why]` is the sentence to show. Another tightness needs only this call again. `START` has the start values.
3. `kapecut.pauses.stop()`, `.state()` and `.onNews(cb)`: `{ tools, size, finding }`, that is how far the download is, its MB, and the voice that is listened to.

The seconds are those of the voice's file, so of the video (ADR 0017), not of the Scene or the film.

## The rule

**One plain JS file in the skill's folder**, without imports, as ADR 0009, 0012 and 0013: KapeCut and an Agent run the same one.

- Speech is what the detector hears and the known words together. A word it missed is so never in a pause.
- A pause is `shortest` seconds or longer without speech, also before the first word and after the last. `stays` seconds of it are left on either side of the speech, 0.1 at least whatever is
  asked for, and nothing at the two ends of the clip.
- **0.1 s more is left**, as the detector ends a word too early (below). So at the start values 0.22 s stay on either side, and a pause of 0.5 s gets 0.06 s shorter.
- **No pauses, and why**: `nobody` speaks; `little`, under 1 s or under a fifth of the clip is speech, as the detector hears a syllable in some music, and what lies between is then no
  pause; `close`, no pause is long enough.

## The detector alone

Silero VAD 6.2.0 (MIT), run by the same whisper.cpp as captions. `detectorOf` (`src/main/speech-tools.ts`) takes it out of the same list of fixed files, each with its size and SHA-256, so the fetching is that of
ADR 0023. To fetch: 10 MB on an Apple Mac, 11 MB on an Intel Mac, 13 MB on Windows, into a folder of its own. With the files of captions here nothing is fetched.
Who fetched the detector and wants captions later gets those few MB again: one folder that is whole at two sizes would be harder to trust. The licences are in `resources/licences/speech/SPEECH.txt`, LICENSE and Settings > Setup.

It runs in a process of its own, below the priority of everything else, and Stop ends that process. An engine can be loaded once in a process, so it is not the one that hears captions.

**Less sure than for captions**: 0.3 instead of 0.5. A word taken for a pause is worse than a pause left in.

## The trial (2027-01-01, Apple M5)

**Made sounds with known words.** 40 short sentences in each, by voices of the Mac's own synthesizer, English and Tagalog text, with 0.2 to 2.5 s between them. Three sets of voices: the numbers were set on the first two, the third
was only checked. Detector alone, start values. How near a cut comes to a word, the worst of 40, for each set:

| Sound | Nearest cut to a word | Words with less than 0.1 s |
|---|---|---|
| Clean | 0.16, 0.22, 0.16 s | 0 of 120 |
| Light noise | 0.12, 0.13, 0.13 s | 0 of 120 |
| Every fourth sentence 20 dB quieter | 0.12, 0.19, 0.15 s | 0 of 120 |
| Loud noise | 0.07, 0.10, 0.13 s | 2 of 120 |
| Quieter sentences in light noise | **into the word** | 9 of 120 |
| Any of these, with the words known | 0.22 s | 0 of 600 |

- The detector alone ended a clean word up to 0.06 s early: the 0.12 s first planned would have left 0.06 s. So the 0.1 s more.
- With `stays` at 0.1 one quieter word in 120 had 0.097 s. In noise more did.
- **A quiet voice in noise can lose a word** without the words of captions. What will be cut is seen and heard before it is done.
- About 23 of 38 s of silence were cut. The rest is what stays, and pauses under 0.5 s.
- Silence, white, pink and brown noise, chords and a hum: no speech, so no pauses.

**Real voices.** Files that were on this Mac, only read. The words are those the caption model heard, so not known for sure.

| | Recordings | Result |
|---|---|---|
| English | 2 finished videos, 124 s and 299 s, with music under the voice | first: 1 pause, 4.9 s, 0 of 290 words in it. Second: 17 pauses, 60.6 s, **6 of 710 words in one**; with the words known 14 pauses, 57.4 s, 0 words |
| Tagalog | none | **not tried** |
| English and Tagalog mixed | none | **not tried** |
| Nobody talks | 20 files: music, effects, app recordings | no pauses in any: 16 `nobody`, 4 `little` |

- At 0.5 instead of 0.3 the detector missed about twice as many words in the second video.
- Those two are cut already, so they have hardly a pause to find; in the second much of what is cut is music between two talks. **No recording of somebody talking to the camera, uncut, was there.** So
  the start values, 0.5 s and 0.12 s, stand on the made sounds, and a trial on such recordings in all three is still to be done.

**Time.** A voice of 10 minutes on the Mac: 5.5 to 6.7 s in the app, with other work going on, of which the detector itself takes 0.3 s; Stop ended it within 0.2 s. **On Windows: not measured.** On an Intel Mac: not measured.

Considered: the loudness alone. It needs no download, but a room, a street or music is as loud as a quiet voice, and it cannot say that nobody speaks.
Considered: only quiet places as a pause. A chair or a car between two sentences is what the user wants cut.
Considered: a longer time around words instead of 0.1 s more. The user's own number would then mean something else for a clean voice and a quiet one.
