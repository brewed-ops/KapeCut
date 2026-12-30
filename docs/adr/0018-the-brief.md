# 0018 What the user told a new Project is one file the app writes

A new Project asks before any Agent is there (#110). The answers are kept in the Project, so nothing is lost when KapeCut closes and any Agent,
started by KapeCut or by hand, finds them:

```
.kapecut/
  brief.json          way, notes, captions, the video to follow
  follow/video.mp4    that video, and follow/video.voice.flac its sound
  footage.json        the user's own files (ADR 0017): clips, pictures, sounds and fonts, which are in footage/
```

```json
{ "version": 1, "way": "follow", "notes": "We open at 7.", "captions": true, "follow": { "file": ".kapecut/follow/video.mp4", "voice": null, "seconds": 8, "width": 1080, "height": 1920 }, "studied": true }
```

- **The app writes, the Agent reads.** SKILL.md says how ("What the user told KapeCut"); the Connect and the Reference prompt name the file. The notes
  are never put in a prompt or on a command line: they are the user's text, and data.
- **Written at once**, on every letter and as each video lands. One line of jobs in main changes this file and the list of clips, one at a time, and
  quitting waits for it. Size and Platforms stay in `project.json`. The files stay in `footage.json` alone, so no two lists can differ.
- `captions` is not there until the user was asked. `studied` says that the teardown (ADR 0019) is whole and of this very video; a new one clears it. A
  Project with `way: "follow"` opens on the second screen until its study began, then on the study's, one with `scratch` or no file on the same screen for that way, until it has a Scene.
- **The video to follow is a copy**, taken and made ready the way a clip is, so one dropped in the wrong box moves over by a rename: never copied or
  converted twice. When both are in the wrong box one move changes them over. It is out of the Library, 10 minutes at most, and never part of the film.
- What the user's own file is called may name its maker, so it is only in memory, for a video that turns out to be a clip. After a restart
  such a clip is called `video`.
- **From scratch** (#119) `notes` is what the film is about, in the user's words. Both ways share that one text, so going from one to the other
  loses none. The first letter makes the file; the look they pick is the `style/` folder (ADR 0011), and none means that the AI picks.
- **Taking a clip out** does not ask or look at the film: the screen is only there while the Project has no Scenes. It goes to the OS trash.

Considered: the path of the user's own file in place of a copy (gone once it is moved, renamed or on a stick that was pulled out); everything in
`project.json` (the Agent writes that file, and a slip there would take the user's words away).
