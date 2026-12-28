# 0010 The Agent says what it did in an activity log, a file in the Project

A saved file says which Scene the Agent worked on, not which Part (#76). So an Agent that follows the instructions adds one
line per step to `.kapecut/activity.jsonl`, and the Crew goes to the exact Part. There is still no socket and no server
(ADR 0005): KapeCut watches the folder and reads the file, and never answers.

```json
{ "agent": "type", "action": "placed", "scene": "scene-3.html", "lane": "type", "label": "friends", "at": 1.2 }
```

- `agent`, a Crew member, and `action` are required. `scene`, `lane`, `label` and `at` (Scene time) name the Part, as
  `window.PARTS` does (ADR 0009). A broken line, an unknown member or a Scene outside the Project: the line is skipped.
- **It is an extra.** An Agent that never writes it gets the Crew of #76, from its saves alone.

**Only the Crew hears of the file.** The folder watch reports it on a channel of its own, so it opens no Scene again, enters no
Library list and holds no Export. "Agent working" and the Agent status follow good new lines, not the file changing.

**Reading.** Main reads from the byte where the last read ended, at most the last 256 KB, and only whole lines: a half-written
last one waits. A shorter file is read again from the start. The page keeps its place in the file with its log, over its own
reloads. Lines there when a Project opens fill the log, without a time, and move nothing.

**A line and its save are one step.** They pair by file when they come within a minute of each other, whichever is first, as
an Agent may take most of a minute to write a whole Scene. A `scenes` line tells `project.json` too. The line's words stay in the log; the save's go. A save after its
line still sends `code` to what changed, and the line's members to their Parts again, as the Parts are there only now. The
price: an unlogged save within a minute of a line about the same Scene has no log line of its own.

**A Part that is not there yet** is waited for: the cursor floats on that Lane, at that moment of the Scene, holding nothing. It
has no cursor on the Stage until then, nor while another Scene is on screen: the Stage would show the wrong picture under it.

**The file is untrusted.** Any program may write it. A line over 2,000 characters is skipped, words are cut to one plain line
and shown as text, and names are only compared with what the film has: none is ever opened as a path. A link out of the
Project, or anything but a plain file, is not read.

Considered: a hook in the Agent's own settings (precise, but one tool only, and it edits the user's settings); lines inside a
Scene's code (they would stay in the film); an entry in `project.json` (each step would reload the film); a time in every line
(Agents tend to guess it, and the log would show the guess as a fact).
