# 0017 A clip's voice is an Audio file that goes where its Scene goes

Extends ADR 0004, 0007 and 0013: a Video file is still drawn, never heard, but which of its pictures a Frame shows is new below.

**Why.** The user's clips have a voice, and it must stay within one Frame of the picture whatever is done on the Timeline. An Audio file
has its own place in Project time, so every trim, move or split of a Scene would leave it behind, and each new edit would need its own
rule to take it along.

**The voice names its Scene.** KapeCut copies a clip to `footage/clip.mp4` and makes `footage/clip.voice.flac` beside it. In project.json:

```json
{ "file": "footage/clip.voice.flac", "scene": "intro.html", "part": "me", "start": 0.4, "from": 12, "to": 15, "volume": 1 }
```

- With a `scene`, `start` is **Scene time**. Second 0 of the voice is second 0 of the video, so `from` and `to` are the seconds the
  Scene asks `frameAt` for: `frameAt(12 + t - 0.4)` here. `part`, when given, is the id of the Part that shows the clip.
- **Where it is heard is worked out, never stored**: `placedSounds` (`skills/kapecut/sounds.mjs`) gives one piece for each Strip that shows the
  Scene, the very seconds whose picture is there. The Timeline, playback and the Export all get their sounds from it, so no edit of
  a Strip, no undo and no save by an Agent can part the two. There is nothing to keep in step.
- On a hold it is silent and goes on after. A Scene that is off, or not in the film, is not heard. In a join the picture blends and the
  voice changes at the cut.
- **Refused in words:** a speed other than 1 for a Scene with a voice, as a voice at another speed is another voice; another time by hand for the
  Part that `part` names; moving, slipping or fading the voice by itself. Its volume, volume points, mute, lock, solo and removal are the
  user's as for any sound. Split and trim with only a voice picked cut the Scene.

**Second 0 is the same moment in both.** A phone's trimmed clip still holds what was cut off, sound may start late or have holes. So the
voice is made with the file's own times kept, and gaps filled with silence. Measured on made clips: 0 ms apart.

**Two clocks.** The picture ran on the computer's clock and sound on the sound card's. While a sound plays, the picture now follows what
the speaker gives, by 5% of its speed at most, so they do not part in a long film.

**The nearest picture.** `frameAt(t)` gave the last picture starting at or before `t`. A picture that starts between two Frames then
waited for the next one: 0 to 33 ms late at 30 fps, half a Frame on average, the voice not. Now it is the picture nearest to the Frame: one
starting up to 0.46 of a Frame later counts. What is left is the rounding to a Frame, half a Frame at most either way; there is no drift. A clip
at the film's own rate shows the same pictures as before.

**A picture is enough.** A clip whose sound cannot be read (damaged, or of a kind this ffmpeg has no decoder for) comes in with what can be read of it, or without a voice, and the user
is told. A sound track that holds nothing gives no voice. Only a stop or a full disk ends it.

**More than one sound track**, as recorders write one for each microphone: the voice is all of them together, each at its own loudness, and all turned down when their loudest moment would be too loud. Tracks in several languages are no
parts of one sound: there only the first counts. Before, the first alone was taken, and a silent first one gave a clip nobody speaks in.

**Cut out of a long recording**, a clip's times may begin at any second. One that starts later than 0.1 s is written anew as it comes in, its pictures as they are, so that it starts at 0, and its voice counts from the
same second. A film made with such a clip before keeps its file and its times.

**One row for voices that do not meet.** Ten clips one after the other are one row of the Timeline, not ten; a voice that is heard over
another, and any other sound, has its own. Mute, solo and lock of a shared row are for every voice in it and show half when only some
are; one voice is picked and switched from the Sound menu, and each block shows its own state.

**The clip itself.** Copied in a hidden folder on the same disk, checked by the app's own decoder, then moved in with its voice: a
stop, a full disk or a clip that cannot be used leaves nothing. The user's own file is only read. What was added is in
`.kapecut/footage.json`, which the app writes and an Agent reads.
The page reads a Video file piece by piece, so a clip of gigabytes is not held in memory.

**Every kind of file the user gives.** Pictures, a logo, sounds and fonts come in the same way, into the same folder and list: `clips` stays as it
was, and `files` stands beside it. A Project from before has no `files`, and an older KapeCut passes over them.

```json
{ "file": "footage/logo.png", "kind": "image", "name": "logo.svg", "width": 3000, "height": 1500, "clear": true, "logo": true, "small": ".kapecut/small/logo.png.jpg" }
```

- **What it is comes from its bytes**, not its name, and each is opened as a Scene will open it before it is taken: a picture decoded, a font loaded, a
  sound decoded to its end. Limits: 100 MB a picture, 30 MB a font, 1 GB and an hour a sound, 500 files.
- **`small` is for the Agent and the box**: about 512 px, made by the page, which reads every kind and turns a phone's photo upright. What can be
  seen through stands on grey squares there, so a white logo is not white on white. The Agent opens that and not a photo of 40 megapixels.
- **An SVG never enters a Project.** It can hold scripts and links. The page draws it as an image, where neither runs, and that PNG goes in. One
  that needs another file is refused, as it would come in with a hole.
- **Made ready where a film needs it.** A picture over 4096 px is made that size, as each one a Scene draws is in memory whole. HEIC becomes a JPG with the
  Mac's own `sips`; elsewhere it is refused with what to do. A sound the app does not play becomes a FLAC. A GIF gives its first picture.
- **A logo** is a picture whose name says so. The Agent may see that another one is.

- **A sound is a voice or music**, `voice` `true` or `false`: guessed as it comes in, and the user's to change (ADR 0023). A sound of an older list is looked at when the Project opens.

Considered: a second folder and list for them (two of everything that can go wrong in the middle of a copy, and the Agent would have to look in two places).

**Only what is heard is decoded.** Decoded, a voice takes up to 23 MB a minute, and a film may use 3 seconds of a clip of 20 minutes. So when a clip comes in
KapeCut works out how long its voice is and how its wave looks, and keeps that in `.kapecut/waves/`; for a clip an older KapeCut took in it does so the first
time the film opens. The page decodes the seconds the Strips show with 5 more on both sides, so most trims are heard at once; past that it decodes
more and the voice joins in. Main cuts those seconds out of the FLAC as they are (`src/main/flac-part.ts`): no program runs for it. A voice
with the same sound in both channels is held as one. A file that KapeCut did not make, is damaged or cannot be cut for sure is decoded whole, as any other sound.

**Made ready, not refused.** Phones record HEVC, often in HDR, and older cameras many other kinds. When the app's decoder on this computer
does not play a clip, ffmpeg makes one that it does (`src/main/convert.ts`): H.264, 8 bit, BT.709, upright, square pixels, every picture at its own time,
a key picture each 30 so scrubbing stays quick. Only what ffmpeg cannot read is refused.

- **HDR** (HLG and PQ) goes through a table KapeCut works out itself, as many an ffmpeg has no HDR filter. Its curve is the one the app draws HDR
  with on a Mac, measured, so the clip looks the same either way.
- **Encoder**: `libx264` at crf 17. Without it `h264_videotoolbox` on a Mac, else `libopenh264`, on Windows last `h264_mf`; with none of them the clip is
  refused and the user is told to install the full ffmpeg. libx264 makes an ffmpeg GPL: one that is shipped with KapeCut must come with its licence
  and source, and runs as a program of its own. An LGPL one would have libopenh264 (BSD) or the system's encoders instead.
- **A Project on another computer.** A clip the Mac plays stays as it is, so on a Windows computer without HEVC its Scene says that it
  cannot be played there. Added again on that computer it is made ready, as a new file for the Scene to name.

**Where a clip shows a whole picture.** The Agent gets some Frames of a clip, not all, so a film ended on a clip that shrinks into a black frame in its last
second. Before the Agent starts, `src/main/film/whole.ts` looks at each clip ten times a second, small: a side with one flat colour whose inner edge
is straight and stands out nearly from end to end is a border. A dark room, a night sky or a plain wall ends raggedly and is not one. `clips.json` then has `whole`,
the seconds to use, and `crop` when the borders never move. A long clip is looked at for its first and last minute, and all of them together get 30 s.

Considered: every clip made anew, so a Project plays anywhere. Minutes of waiting for each phone clip and a second loss of quality, for the few
Projects that move.
Considered: the voice in Project time, moved by each edit as Sound follows does. Every way to change a Strip, by hand, by undo and by an
Agent, would have to know of it, and one that did not would put a voice out of step without a word.
Considered: playing the sound of the Video file itself. The film's sounds would then come from two places with two sets of rules, and an
Agent could not cut, lower or see the voice.

**Since 0031** a voice marked `paced` goes along when its Scene plays at another speed, and can be taken off its clip.
