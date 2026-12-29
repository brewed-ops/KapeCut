# 0017 A clip's voice is an Audio file that goes where its Scene goes

Extends ADR 0004 and 0013; ADR 0007 stays as it is: a Video file is drawn, never heard.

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

**The clip itself.** Copied in a hidden folder on the same disk, checked by the app's own decoder, then moved in with its voice: a
stop, a full disk or a clip that does not play leaves nothing. The user's own file is only read. What was added is in
`.kapecut/footage.json`, which the app writes and an Agent reads. A clip that does not play is refused by name, not converted.
The page reads a Video file piece by piece, so a clip of gigabytes is not held in memory.

Considered: the voice in Project time, moved by each edit as Sound follows does. Every way to change a Strip, by hand, by undo and by an
Agent, would have to know of it, and one that did not would put a voice out of step without a word.
Considered: playing the sound of the Video file itself. The film's sounds would then come from two places with two sets of rules, and an
Agent could not cut, lower or see the voice.
