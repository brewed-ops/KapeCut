# 0043 Music goes down under a voice: KapeCut places the volume points

**Why.** Music that is right between two sentences is too loud under them. By hand that is four Volume points for every sentence, and all of them again after each cut.

**It is written as Volume points** (ADR 0004), so the Stage and the Export need nothing new: `gainPoints` stays the one place that knows how loud a sound is, and the user sees the points and
can move them. The entry of the music gets one new key, `down`: how far of its `volume` it goes down, 0 to 1. `volume` is what it comes back to. No `down`: nobody decided, and nothing happens.
0: the user switched it off. The switch writes 0.75, which is 12 dB.

**Under the voice, not only under itself.** Both files are measured (LUFS, `src/main/music-down/loudness.ts`, kept in `.kapecut/film/loudness.json`). Music that is louder than the voice goes down from where the two
are as loud, so at 0.75 it is 12 dB under a soft voice too; a voice's own `volume` counts. Music that is softer than the voice goes down from its `volume`. In a real recording of a call (-29.5 LUFS) with a loud song
(-12.4 LUFS), 12 dB of the song's own volume left it 5 dB louder than the voice. What cannot be measured, or not yet, is taken as before: from `volume`. Only for music that goes down.

**Where** (`src/main/music-down/place.ts`, pure). It is all the way down 0.2 s before the first word and until 0.3 s after the last, falls in 0.35 s and comes back in 0.8 s. In a pause under
2.5 s it stays down, so it does not pump in a breath. The times of a voice go through `placedSounds`, as what is heard does: a Scene in several Strips, trimmed, at another speed or on a Hold needs no
rule of its own. A muted voice turns nothing down.

**A voice** is a sound that names its Scene and is no Soft sound (a clip's Voice, a Speaker's Line), or a file that is known as one (`voice` in `footage.json`, `voice/`). All other sounds are music.
The user changes that guess with the switch that is there today (ADR 0023). Soft sounds are neither.

**When somebody speaks** is an input. The words KapeCut heard (`.kapecut/words.json`) come first, as they are the surest; a file with none in that list has nobody speaking. A file it did
not hear yet goes by how loud it is (`src/renderer/viewer/loud.ts`), against its own quiet: a clap counts as a word there. Where the pauses of a voice were looked for (#135, ADR 0040) the detector's speech and the
known words count together: a word that either of them missed is so still spoken. It is read from `.kapecut/film/speech.json` in `src/main/music-down/film-music.ts`. Nothing is fetched or listened to for music alone.

**The page asks, main writes.** The page knows the Strips, the lengths and the loudness; main knows the words and owns project.json. The page asks after each time the film is laid out, new words,
and another guess about a file, and not while the AI is at work: then once, when it ends. The Export waits for it.

**Points of the user or the AI are never written over.** As with Soft sounds (ADR 0039), KapeCut remembers what it wrote: `.kapecut/film/music-down.json` has a mark (a hash) of each list of
points. Points whose mark is not there are somebody else's, and that music is left alone; the controls say so and offer to place them again. It is a list of marks and not only the last, or an Undo would
bring back points KapeCut no longer knows. The marks are written before the film, so a crash between the two never makes KapeCut's points the user's. The points in the film are always on that list, however old they are. Locked music stays as it is.
**The last point taken away by hand** is a No to all of it: `down` becomes 0, the music has its `volume` again, and KapeCut says that it leaves it alone. Else the points would be back at once.

**Undo.** New points after an edit are no step of their own: they join the step of that edit, so one Undo takes back both. They never end Redo. Undo and Redo take the points of music that goes down as one value: when KapeCut learned more of a voice in between, half of the old line and half of the new one
would be nobody's, and so count as the user's.

**On for new films.** A film without Scenes gets `music: true` in its brief. In such a film the user's own music of 5 s or more has `down` from the start; shorter sounds are effects. A film from before
has no such key and sounds as it did until the switch is used.

Considered: turning it down only while mixing (the user could not see or move anything, and loudness would be in two places); a compressor that listens to the voice (it reacts after the first word, and
pumps); one switch for the whole film (a sound of the street and a song want different things).

Not solved: a voice over a loud, even noise that was not heard for words may be missed; a sound file the user never said is their voice counts as music.
