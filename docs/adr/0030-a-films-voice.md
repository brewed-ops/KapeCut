# 0030 A film's voice: the AI writes the lines, KapeCut has them said, and the Scenes take their length

**Why.** Somebody who has picked a voice once, their own too, wants each film spoken by it without more work: written, said, in its place on the Timeline and captioned. A film
without a voice is made as before.

**Who speaks is picked on the new Project's screen**: no voice, my recording, or a voice of the user's ElevenLabs account. It is kept in the brief and remembered for the next film.
"My recording" is the **Voice recording** of ADR 0023 and nothing new. For a film that is there, **Sound > Voice...** has all of it spoken, or spoken by another voice.

**The words come first, the pictures after.** A Run with a voice has one round more, before the film:

1. The AI writes the plan with a `line` for each Scene (`voice.md`), and nothing else.
2. KapeCut has each line said and writes `.kapecut/film/voice.json`: how long each Scene is, and when each word is said, in Scene time.
3. The AI makes the film with those lengths and times. KapeCut puts the sounds in `project.json` and says so when a Scene ends before its voice.

The other way round, a line would be squeezed into pictures that are there, and nothing would land on a word.

**A line is one Audio file that names its Scene** (`voice/<scene>-<hash>.flac`), so all that works on a sound works on it, and it moves and goes with its Scene. What the user did to it by hand
stays when its words change, but for a cut, which was of the old words. One they took out stays out.

**Nothing is said twice.** The name of the file holds the voice, the model and the words. A line that did not change has its file, so it takes no characters; a changed one is said again alone, with
the lines around it sent along as context, and only its Scene is fitted to it. A Run that stopped halfway goes on with what was made. A film keeps the voice it was made with when another is picked for
the next one, until the user has all of it spoken again: otherwise one new line would be somebody else's. Only when the account
does not have that voice any more is all of it spoken by the one that is picked. When only the voice of a change could not be made, Go on makes the voice: the request in `asks.json` says that the AI did its part.

**Captions need no Whisper.** The service gives the time of each letter. KapeCut puts the words in `.kapecut/words.json`, where the words it hears itself go. They are on unless the user said no.

**Tried with two real films** of 23 and 29 seconds, in English and Taglish: Whisper heard each word in the exported film 0.03 to 0.06 s from where KapeCut has it (the middle one; nine of ten
within 0.21 s). A line of 40 letters that was changed took 40 characters.

**All lines are equally loud**, -16 LUFS with peaks under -1.5 dB, by one gain for the whole line.

**The account and its characters.**

- The key is typed in the window of ADR 0028 and kept in a file of its own, `voice-key.json`, in the same way. The page, the AI and the Project never get it.
- A line goes whole, in one question: the model takes 100,000 characters. When no answer comes in time the line may be paid for all the same, so KapeCut says that and does not ask again by itself.
- The exact number of characters is said before they are used. More than 1,500 for one film is asked in a window of the system, as a Scene can press what the user can (ADR 0024).
- To hear a voice plays the sample the account has, which takes nothing.
- KapeCut does not copy voices. That is done on ElevenLabs' own site, and KapeCut says that it must be the user's own voice or one they have permission for.

**No free voice yet.** Engines were tried on 2026-12-31 on a Mac with an M5, for a licence that allows them in KapeCut, on the user's own computer, in English, Tagalog and Taglish. Whisper read
back what they said; for real recordings of Filipinos it gets 12.2% of the Tagalog words wrong.

| | Licence | Words wrong: English, Tagalog, Taglish | Time for a second of sound | Memory |
|---|---|---|---|---|
| ZONOS3-Mini, a voice of its own | Apache-2.0 | 0%, 3.8%, 22.8% | 0.4 s | 2.5 GB |
| ZONOS3-Mini, after a Filipino recording | Apache-2.0 | 0%, 7.5%, 4.3% | 0.4 s | 2.5 GB |
| VoxCPM2, a voice described in words | Apache-2.0 | 0%, 1.3%, 8.7% | 1.6 s | 4.8 GB |
| VoxCPM2, after a Filipino recording | Apache-2.0 | 2.4%, 2.5%, 10.9% | 2.1 s | 4.8 GB |

Out: Piper's Filipino voice (its data may not be used commercially), OmniVoice (no clear licence), Kokoro, Qwen3-TTS, Chatterbox and Supertonic (no Tagalog). ZONOS3-Mini can also speak after a
recording of six seconds. It is not in KapeCut because it is 2 GB to download and another 600 MB for the times of the words, takes 2.5 to 3.4 GB of memory, has not been tried on Windows, has no
program for an Intel Mac, and no Filipino has listened to it and said that it is good. The numbers say the words are right, not that it sounds like a person. With the eleven lines of two real films it said a sentence
of nonsense after one short Taglish line, and 23.1% of the Taglish words were wrong.

Considered: the AI makes the sound itself (it would need the key and a shell); one sound for the whole film (a changed line would cost all of it, and cutting a Scene would cut the voice);
voicing after the pictures (above); a form for the key in the film's page (a Scene could read it).
