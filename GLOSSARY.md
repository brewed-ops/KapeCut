# KapeCut Glossary

## Language

**Project**:
A folder holding one video: its frame rate, its size and the ordered list of Scenes that make it up.
_Avoid_: workspace, timeline

**Scene**:
One self-contained page that can draw any moment of itself on request, given a time in seconds. A Project plays its Scenes in order.
_Avoid_: clip, slide, composition

**Strip**:
One place of a Scene in the film, saying which part of the Scene plays there and how fast: an entry of `scenes` in project.json (ADR 0013). A Scene may have several. A plain file name is a Strip that plays the whole Scene.
_Avoid_: clip, segment, shot, track

**Hold**:
A Strip that shows one moment of its Scene for a while. H puts one in at the playhead; its ends make it longer or shorter.
_Avoid_: freeze frame, still (that is a picture for checking)

**Speed**:
How fast a Strip plays its part of the Scene, 0.25 to 4 times, typed or dragged with F held. The same moments in less or more time: its Parts, beats and Notes stay on theirs.
_Avoid_: rate, tempo, time stretch

**Turned off**:
A Strip that keeps its place in the list but takes no time in the film and is not exported: a thin dimmed tab on the Timeline, a dimmed tile in the Scenes grid. V turns it off and on.
_Avoid_: disabled, hidden, muted (that is sound), removed (then no Strip is left)

**Trim**:
Moving an end of a Strip, by drag or by key, so it starts later or ends sooner. What is trimmed off stays in the Scene and can be pulled out again; the film closes up by itself. A sound and a Part are trimmed by their ends too, and by the same keys at the playhead.
_Avoid_: cut (that takes what is selected away), crop

**Roll**:
Moving the cut between two Strips: one gets longer as the other gets shorter, so the film keeps its length and sounds and Markers stay. T held and a drag of an end, or Alt with comma and full stop on a picked end. A Strip that is off is passed over.
_Avoid_: trim (that changes how long the film is), join

**Slide**:
Moving a Strip as it is between its two neighbours, which give and take, so the film keeps its length. U held and a drag, or Alt with comma and full stop on a picked Strip. The first and the last Strip of the film have only one neighbour, so they do not slide.
_Avoid_: slip, reorder (that changes who the neighbours are)

**Split**:
Making one Strip two at the playhead, which together show what it did, Frame for Frame.
_Avoid_: cut, blade, razor

**Join**:
How a Strip comes in from the one before, when that is not a hard cut: a cross fade, a dip to a colour, a push, a whip or another of the 21 kinds, over a few Frames around the cut (ADR 0013, 0032). The film keeps its length: both Scenes play on into what was trimmed off there, or hold their outer Frame. At most half of each Strip. It goes when either of its two Scenes is taken out.
_Avoid_: effect. The window calls it a transition where a user looks for one (the Effects tab)

**Effect**:
What KapeCut draws over a finished picture: on one Strip, for all or a part of it, or over a stretch of the film whatever Strips are there (ADR 0032). Several lie over each other in the user's order. It is an entry of project.json, never code in a Scene.
_Avoid_: filter, plugin

**Look**:
A ready colour for a Strip with one slider for its strength, beside the eight sliders of its colour by hand (ADR 0032).
_Avoid_: filter, preset, LUT

**Scene error**:
Why a Scene cannot draw: it failed to open (no `renderAt`, wrong canvas size) or threw while drawing. The Stage shows either on a SCENE ERROR overlay. One that failed to open is also marked in the Scenes grid and on the Timeline, and Export refuses until it is fixed.
_Avoid_: crash, broken Scene

**Scene time**:
Seconds from the start of one Scene. Every pixel a Scene draws is decided by Scene time alone, so the same time always gives the same picture.
_Avoid_: playhead, position

**Frame**:
One picture of a Scene at one Scene time. Frame number `f` is the picture at `f / fps`.
Frames are also counted across the whole video: whole-video Frame `f` is at Project time `f / fps`, because every Scene
lasts a whole number of Frames (a fractional length rounds up).

**Design size**:
The width and height a Project is authored at (e.g. 1080x1920 for 9:16). Always even numbers.
_Avoid_: canvas size, resolution

**Export**:
Turning a Project into one MP4 file on disk.
_Avoid_: render (reserved for drawing a single Frame)

**Export resolution**:
The output size chosen at Export time (720p, 1080p, 1440p, 4K). Scales the Design size; never changes the aspect ratio.
_Avoid_: preset, quality

**Platform**:
An app the video will be posted on: TikTok, Instagram Reels, Facebook Reels or YouTube Shorts for a tall film, YouTube for a wide one. A Project names one, several or none, in `platforms`.
_Avoid_: channel, destination, network

**Safe zone**:
The part of a 9:16 Frame that all the Project's Platforms leave free of their own buttons and captions. YouTube, and any other shape, has none: no numbers are published. The Stage shades the rest while the user has **Safe zone** turned on, which is off at first and kept on this computer; never the Export. A guide: the Platforms publish the numbers for ads only (ADR 0012).
_Avoid_: safe area, margins, title safe

**Note**:
A user's remark pinned by one **Mark**, numbered, and marked done once the Scene is fixed. Notes are how the user asks the Agent for changes.
_Avoid_: comment, feedback

**Mark**:
What a Note is pinned to: a point, a box or a pencil drawing (a stroke, of one or more lines) on one Frame, or a span of Project time (which may cross Scenes, and moves with the Scene it starts in).
_Avoid_: annotation, selection

**Project time**:
Seconds from the start of the first Scene. The Scenes follow each other in order, so a Project time names one Scene and one Scene time in it.
_Avoid_: global time, timecode

**Part**:
One named thing inside a Scene that starts and ends at a Scene time: a headline, a picture, a camera push. A Scene says which Parts it has, in `window.PARTS` (ADR 0009); one that does not still plays. A Part with an `id` in a Scene made with `kcParts` can be edited by hand. On the Timeline a Part is a clip, which brightens while the playhead is on it.
_Avoid_: layer, clip, element, track

**Hand edit**:
A value of a Part the user changed in KapeCut: its start, end, words, place, size, turn, opacity, colour or easing, or **Points** for some of them. Kept in `edits.json`, and it wins over the Scene's own value (ADR 0015). What the user did to a Strip, a sound or a marker is one too, in `project.json`. The Agent changes a hand edit only when the user asks. When a save from outside changed or dropped one, a line over the Lanes says which, with Put mine back and Keep it. It shows in every Strip of the Scene. A clip with one has a small dark dot; Edit > Put Part back takes it out, and in the Motion panel each value has a button that does.
_Avoid_: override, tweak

**Point**:
Where a Part is, how large, how turned or how much seen at one moment of it, set by hand; between two the value goes over by the easing of the later one. Place, size, turn and opacity have points of their own. They go with the Part when it is moved and stay on their moment when its start is trimmed. A dot on its clip; while the Part is selected the Stage draws the path its place makes. Kept in `edits.json` as a **Hand edit**. Not a **Volume point**, which is a sound's.
_Avoid_: keyframe, waypoint, node

**Lane**:
A strip across the Timeline, holding one kind of Part or one Audio file; **Voices** that are never heard at the same time share one. Parts of one Lane that are on together get a row of it each, so no clip hides another. The Part Lanes are layout, type, camera and light, in that order, with the moves Lane under them: a dot where each Part starts and at each beat of `window.EVENTS`. One button hides them.
_Avoid_: track, layer

**Scene layout**:
Where each Strip sits in Project time and which moment of its Scene each Frame shows, given the lengths the Scenes report. The one place that knows. A broken Scene keeps its last good length;
one that never opened holds 1 s so its error shows in place. A Scene still loading has no Frames yet.
_Avoid_: timeline (that is the panel), track

**Timeline**:
The panel under the Library and the Stage that lays out the whole Project in Project time: its Strips, one Lane per kind of Part, the Lanes of its Audio files, a numbered pin per Note, a row for the **Markers**. Its bar holds the time and the transport.
_Avoid_: track view, sequence

**Playhead**:
The line on the Timeline at the Project time on screen. Dragging it seeks. It is a picture of Project time, not a time itself.
_Avoid_: cursor, scrubber

**Selection**:
What is picked: Strips, sounds and Parts that can be edited, one or many together, or else one **Join** or one effect over the film by itself. It is one answer for the keys, the menus and the panels, so what shows as picked is what a key works on. Cut, Copy, Paste and Duplicate work on the Strips and sounds in it, Remove also on a Join and on what lies over the film, Nudge on the sounds and Parts, an effect, and the length of a Join. When another list is saved it stays on the same things; one that is gone, or cannot be told from its twin, is let go.
_Avoid_: highlight, focus (that is where the keyboard is)

**Not in the film**:
A Scene's page in the Project folder that no Strip shows. The rows under the Scenes grid list them: put one back in, or move it to the trash after a question. Removing a Strip from the Timeline leaves its page so.
_Avoid_: unused, deleted, orphan

**Marker**:
A moment of the film the user marked, with a name or without one, in `markers` in project.json. It is a Project time, so it stays where it is when Scenes move, unless **Sound follows** is on. On the Timeline only: never in a Scene's picture, a Note's or an Export.
_Avoid_: cue, bookmark, flag, pin (that is a Note's number)

**Sound follows**:
A switch of the Project (`soundFollows` in project.json), off until the user turns it on: when a trim, a speed, a hold, a removal, a Scene put in or one turned off makes the film longer or shorter, everything in Project time after that place moves with it: Audio files, Markers, effects over the film and what lies on top of it (words, pictures, clips, shapes), also where a hand edit put it. Words, a picture or an effect over that very place get longer or shorter; a clip keeps its length, as its sound does. Nothing the user put on top goes because the Scene under it did. Off, all of it stays at its Project time. Changing the order of the Scenes moves none.
_Avoid_: ripple, link, lock

**Range**:
A stretch of the film between an in and an out point, in whole Frames, that Loop plays again and again and an Export can take alone. With one point set it runs to that end of the film. A working mark, not part of the film: it is kept with the window until KapeCut closes, never in project.json, so the Agent does not see it and Undo does not hold it.
_Avoid_: selection (that is what is picked), work area, in/out

**Snapping**:
A dragged edge on the Timeline catching on what is within a few screen pixels: the playhead, a cut, the start or end of a clip or an Audio file, a beat or a Marker. A line names what it caught on. On until the user turns it off, on this computer; Alt (Option) skips it while it is held.
_Avoid_: magnet, sticky

**Stage**:
The panel in the middle that shows the picture at the Project time on screen, fitted and centred. Its title row names the Scene and holds Note and Pencil. A click on it picks a Part, the same as on the Timeline; what is drawn over the picture is never in a still or an Export.
_Avoid_: viewer, preview, canvas

**Drawn ahead**:
Of a Scene too heavy to draw in time: small pictures of its Frames, made in a hidden window and kept for the next time the film is opened, as long as nothing they show has changed. Play shows them in its place. Paused, the Stage shows the Scene itself (ADR 0025). Never in an Export.
_Avoid_: cache, proxy, preview, pre-render

**Scenes grid**:
The thumbnails under the Library, one per Strip in order, the current one outlined. A Scene moves to another place in the order by drag or by keyboard, and its Notes go with it.
_Avoid_: Scene list, playlist, shot list

**Audio file**:
A sound file a Project places at a start (Project time) with a volume: the whole of it, or a piece (`from`, `to`, seconds into the file), with a fade in and out when it has one and **Volume points** for how loud it is over time. Played with the Scenes and mixed into the Export, both by the same rules (`skills/kapecut/sounds.mjs`). A split makes two of one file.
_Avoid_: track, clip

**Clip**:
A video of the user's own, copied into the Project's `footage` folder (ADR 0017), or made ready there when this computer cannot play its kind. A Scene draws it as a **Video file**; its sound is its **Voice**.
_Avoid_: asset, media, upload

**Cut-out**:
The person in a **Clip** without what is behind them: a see-through **Video file** beside the Clip, made on the user's computer with "Cut out the speaker" (ADR 0033), for the seconds the film uses. Its pictures have the seconds of the Clip, and the **Voice** stays the Clip's.
_Avoid_: mask, matte, green screen

**Your files**:
What the user gives a film to be used in it: Clips, and pictures, a logo, sounds and fonts, added in a new Project or in the Library. Copied into `footage` and listed in `.kapecut/footage.json` (ADR 0017), each picture and font with a small picture of it for the Agent. A picture is used as it is; a sound becomes an **Audio file** once the film plays it.
_Avoid_: assets, media, uploads

**Voice**:
The sound of a **Clip** as an **Audio file** that names its Scene. It has its start in Scene time and is heard wherever a **Strip** shows that Scene, so it is always with its picture: it moves, is cut and goes away with the Scene, and is silent on a **Hold**. A **Voice recording** is one too.
_Avoid_: linked audio, original sound

**Pause**:
A stretch of a **Clip** in which nobody speaks, long enough to cut, also before the first word and after the last. Which stretches are one is said in `skills/kapecut/pauses.mjs` (ADR 0040).

**Cut the silences**:
The button that takes the **Pauses** out of a picked **Clip**, once they were seen on it and heard without them. The Clip is then several **Strips** in a row, and each Pause can be put back. "Silence" is in the name of this button, and of the code and the tool behind it, and nowhere else.
_Avoid_: silence for a **Pause**, gap, dead air

**Soft sound**:
A small, quiet sound KapeCut makes itself and puts on a beat of the film, by the `kind` of the beat in `window.EVENTS` (ADR 0039). An **Audio file** in `soft-sounds/` that names its Scene, so it goes with its clip, rings out over a cut and can be moved, muted, made quieter or taken out by hand. On for a new film unless the user picks "No sound", which the **Brief** keeps.
_Avoid_: sfx, whoosh, hit; **Crew sounds** (those are of the app, never of the film)

**Voice recording**:
A sound among **Your files** in which the user talks, `voice` in `.kapecut/footage.json`. KapeCut guesses whether a sound is one or music and the user can say otherwise (ADR 0023). It leads the film, as an **Audio file** over all of it, or in pieces that name their Scene. In the interface it is "My voice".
_Avoid_: voice-over, narration

**Speaker**:
Who speaks a film: nobody, the user in a **Voice recording**, or a voice of their ElevenLabs account, their own copied one too. Picked on a new Project, kept in the **Brief** and remembered for the next (ADR 0030). In the interface it is "voice".
Only in the button "Cut out the speaker" and its row in the panel it is the person in the picture; what that makes is a **Cut-out**.
_Avoid_: narrator, voice-over artist, TTS

**Line**:
What the **Speaker** says while one Scene is shown, `line` in the **Film plan**. The Agent writes it, KapeCut has it said once and puts it in that Scene as an **Audio file**. The Scene is as long as its Line needs. A changed Line is said again alone.
_Avoid_: script, narration, voice-over

**Captions**:
What is said in the user's Clips and **Voice recordings**, or by its **Speaker**, as words on screen in time with the voice (ADR 0023). KapeCut hears the words, or has them from the service that said them, and makes the lines of text; each line is a Part of the Scene in which it is said, and the user corrects it like any other. The Agent sets only how they look.
_Avoid_: subtitles, transcript

**Slip**:
Playing another piece of an Audio file, or other moments of a Scene, as long, in the same place of the film. A Hold that is slipped holds another moment. Y held and a drag slips a Strip, with its first and last Frame shown. For a sound it is the grip at the foot of its block; the brackets `[` and `]` slip either by a Frame.
_Avoid_: slide (that moves a thing between its neighbours), offset

**Volume point**:
How loud an Audio file is at one moment of it; between two the volume goes in a straight line. It stays with that moment of the sound when the sound is moved, trimmed, slipped or split. While a sound has any, they are its volume.
_Avoid_: keyframe, automation, envelope

**Down under a voice**:
The switch of a piece of music, `down` in its entry of `audio`, by which it goes down where somebody speaks and comes back after (ADR 0043). KapeCut writes that as **Volume points** and places them again after each edit. Points the user or the AI set are left alone. On for the music of a new film.
_Avoid_: ducking, sidechain, auto-mix

**Mute, Solo, Lock**:
The three switches of an Audio file's Lane. Mute: not heard, in the Export neither. Lock: no edit changes, moves or removes it, though it can be muted and copied. Both are kept in the Project and can be undone. Solo: only the soloed ones are heard here, for listening; it is not saved and the Export stays the same. In a Lane that several **Voices** share they are for all of them, and show half when only some are; one alone is picked and switched from the Sound menu.

**Video file**:
A video in the Project folder that a Scene draws, one exact picture per Frame, through KapeCut's `kc-video.js` (ADR 0007). Its picture only: its sound is not played or exported. The sound of the user's own is there as a **Voice**.
_Avoid_: clip, footage, media

**Library**:
The panel at the top of the left column, with the Project folder's path and a tile for every file in the Project folder except project.json, the Notes and the Scene pages; the Style is one tile. Images and videos show their picture, audio its wave, the rest an icon and their name. A file dropped anywhere on the window, or picked with +, is copied into the Project and shows here, one of **Your files** in `footage`; an audio file drags onto the Timeline to become an Audio file of the Project. Other kinds sit here for Scenes to use by their path.
_Avoid_: Files, media, bin, assets

**Set-up state**:
A Project folder opened before it has a Scene: no project.json yet, or one with the size and Platforms and an empty `scenes`. The Library works, the Scenes grid and Timeline wait for the Agent, Export is off. The New Project screen comes first.
_Avoid_: empty project, new project

**Agent**:
The AI coding tool the user builds and fixes Scenes with: Claude Code, Codex, OpenCode or any other that can read and write files. The user presses a button and KapeCut starts Claude Code, Codex or Google's Antigravity CLI itself, or works with a model by the user's **API key** (a **Run**), or runs one beside KapeCut and pastes KapeCut's prompts into it ("Use my own AI program"). On screen it is always "your AI", and never "agent".
_Avoid_: Claude (except for what only Claude Code has), AI, bot, model

**Account**:
One sign-in of an Agent. The first is the one the user's own program has. More of ChatGPT or Claude can be added in Settings, each in a folder of KapeCut's own, with a name the user gives (ADR 0035). One of each Agent is in use, and only the user changes which.
_Avoid_: profile, login, user

**Next AI**:
The Agent that goes on in the same **Run** when the one at work is used up: the first of the user's list that can (ADR 0042). The list takes one of each maker, with the **Account** in use, and is off until turned on. In the interface it is "the next AI".
_Avoid_: fallback, backup, failover

**Crew**:
The eight named cursors that show the Agent's work by job: scenes, layout, type, camera, light, sound, code and review. A job, not a count of AIs: one Agent may do all eight, and one member may show several cursors at once.
_Avoid_: agents, bots, swarm

**Connect your AI**:
The window that makes an Agent ready for a **Run**: it installs Claude Code, Codex or Google's program with its maker's own installer and opens its maker's sign-in page, or takes an **API key**. Shown while the AI in use is not ready, or when several are and the user has not picked one yet. Which one is used is seen and changed beside Start, Study and Ask, and in Settings.
_Avoid_: login, authenticate; the Connect prompt is another thing

**API key**:
What the user makes at a service (DeepSeek, Gemini, Qwen, OpenRouter, Grok or an address of their own) so that KapeCut can work with one of its models. It is typed in a window of its own. One is kept at a time, encrypted, with the one address it may be sent to (ADR 0028). On screen the Agent then has the service's name.
_Avoid_: token, password, credentials

**Run**:
One job the Agent does because the user pressed a button: KapeCut starts the user's own Agent for the Project folder, or asks the model of their API key, hears what it does and can stop it (ADR 0016). One at a time. In the interface it is "your AI" or its name: "Claude", "ChatGPT", "Google", "DeepSeek".
_Avoid_: session, task, process

**Show**:
A save of the Agent carried out by the Crew: each thing that changed is seen where it was and is taken to where it is now (ADR 0022). Only what really changed, after it changed: the film never waits for it.
_Avoid_: animation, transition, Replay build (that one is staged)

**Unsaved clip**:
A Part of a page the Agent is still writing, on the Timeline as soon as its entry is whole in the text: dashed, and no part of the film (ADR 0022). The saved page takes its place.
_Avoid_: ghost, preview, draft

**Live build**:
The Agent saves a long Scene in steps, its Parts first and then their drawing, so the user sees it being built (ADR 0022). On at first; "Build the film live" in Settings > General turns it off, and then no prompt asks for steps and each Scene is saved once. Live cursors, in the Crew menu, is another switch: whether the arrows show what is saved.
_Avoid_: live mode, streaming, Replay build (that one is staged)

**At work**:
What one cursor is while a **Run** goes on: out of the dock, at the Scene or the page the Agent has in hand, with a few words of what was heard from it. Between two things heard it rests there.
_Avoid_: busy, idle

**Following**:
The Stage, the Code panel and the playhead going along with a **Run**: to the Scene in hand, and through each Scene that comes in. The user's first press, scroll, key or edit in the editor ends it; "Follow your AI" starts it again (ADR 0022).
_Avoid_: auto-play, live mode; Follow (a way to begin a film, from a Reference video)

**Crew log**:
The list of what the Agent did in a **Run** and what the Crew did, step by step, with the step at hand at its foot (ADR 0027). Lines of the **Activity log** that came at once are one row. Beside Notes as a tab of the same panel. KapeCut's own saves get no line.
_Avoid_: history, activity feed

**Activity log**:
`.kapecut/activity.jsonl` in the Project, where the Agent adds one line per step, so the Crew goes to the exact Part (ADR 0010). An extra: without it the Crew follows the saves.
_Avoid_: Crew log (that is the panel), session log

**Crew sounds**:
The small sounds of what the Crew does, live and in a Replay build (ADR 0026). Made by KapeCut, never part of the film or an Export. One switch in the Crew menu.
_Avoid_: sound effects (those are the film's)

**Replay build**:
A fast, staged showing of a finished Project being put together by the Crew, started by the user and labelled as a replay. At its end the film bursts out over the whole window and plays. Never the Agent's work as it happens.
_Avoid_: live build, simulation

**Template**:
A ready-made look for a whole video that the user picks by watching it play: a written guide, finished example Scenes and what the user has to bring. One folder each (ADR 0011). KapeCut ships some; File > Save as Template keeps a film's look as one of the user's own, in app data, marked "Yours" on the wall.
_Avoid_: theme (that is KapeCut's own colours), preset, skin

**Pack**:
One of the user's own Templates as one file, `.kapepack`, to send to somebody (ADR 0029). **Share** under a Template makes it; dropping it on the window or **Install a pack** on the wall shows a card first, then puts it with the user's own. It is a look, never a new feature of KapeCut.
_Avoid_: plugin, extension, add-on, theme

**Skill**:
Directions for the user's AI in a folder with a `SKILL.md`: a look, a way to move, to tell a story, to research. **Add a skill** copies one into the Project, from this computer, a file or a drop, and every Run reads it (ADR 0038). A Project has five at most, and beside them any that come with KapeCut.
_Avoid_: plugin, extension, prompt pack

**Style**:
The copy of a Template, or of the look of a user's own reference, inside one Project, which the Agent follows for every Scene: its `style` folder. A Project has at most one. On screen it is the "look".
_Avoid_: theme, brand kit

**Brand**:
A name, a logo for dark and for light grounds, up to six colours each with its use (ground, words, accent), a font for headlines and one for text, and a look for captions (ADR 0041). The user keeps several in Settings, one of them for new films; a film has a copy of its own, its `brand` folder, with the files of its fonts. In a film edited by hand it comes first in every list of colours and fonts, its logo first in the Library. A Style says how a film moves, a Brand with which colours, fonts and logo.
_Avoid_: brand kit, theme, style, identity

**Reference**:
The user's own video or picture whose look they want, in the Project as hidden still pictures only (ADR 0011). The Agent writes a Style from them, with one sample Scene that the user says yes or no to in KapeCut. A Project has at most one.
_Avoid_: inspiration, source video, moodboard

**Templates tab**:
The tab beside the Library with the same wall of Templates, the Project's Style marked with a check. Using another one changes the Style: the old one goes to the OS trash, after a question when its files were edited. The Scenes stay as they are until the user asks the Agent to redraw them.
_Avoid_: style picker, theme switcher

**New Project screen**:
"Where will you post it?": the Platforms, the size and the way to start, in the editor's place, beside a small film in the picked shape. Shows in a folder with no project.json and no Style, and from **Change** in Set-up state. Following a video, starting from scratch or using your own AI program writes the choice into project.json; a Project with Scenes never shows it.
_Avoid_: wizard, onboarding, start screen

**Brief**:
What the user told a new Project before any Agent came: how they start, notes for your AI (from scratch: what the film is about), captions or not, **Soft sounds** or not, and the **Video to follow**. Kept in `.kapecut/brief.json`, which KapeCut writes and the Agent reads (ADR 0018).
_Avoid_: settings, prompt; its notes are not **Notes**, which are pinned on Frames

**Video to follow**:
A video whose timing, look and motion the film takes, copied to a hidden folder of the Project and never part of the film. At most one. In the interface it stands beside **Your files**.
_Avoid_: reference (that is stills for a **Style**), inspiration, source

**Follow screen**:
"Drop in a video and your files.": the second screen of a new Project, after "Follow a video": a box for the Video to follow, one for **Your files**, and the notes. All of it is kept as it is filled in; the Project opens there until the user goes on.
_Avoid_: wizard, import dialog

**Film plan**:
The Scenes of a film that is being made, each with its length and a few words, in `.kapecut/plan.json`. Those that are not there yet stand on the Timeline as outlines, no part of the film.

**Request**:
A change of the film the user asked for in plain words, in the box under the Stage, or with a button that asks for one job ("Ask your AI to fix the open Notes"; `agent/asks.ts` has their words, `change.md` what to do for each). Kept with its answer in `.kapecut/film/asks.json`; one that waits is never lost (ADR 0021).

**Look**:
KapeCut draws the film, checks it, and hands pictures and faults to the AI that made it, which cannot see it itself. At most two after a film (ADR 0021).

**Teardown**:
What happens in the Video to follow, **moment** by moment, with the measured time of each: shot, camera, type, layout, light, sound and transition. KapeCut measures the numbers, the Agent describes the rest, KapeCut checks it (ADR 0019). In `.kapecut/follow/teardown.json`. In the interface it is "what happens".
_Avoid_: analysis, transcript, breakdown

**Moment**:
One piece of the Video to follow: a shot, or a part of a long one. A row on the Study screen.
_Avoid_: scene (that is a page of the film), segment, beat

**Study screen**:
"Studying your video.": the third screen of a new Project that follows a video, after "Study the video". A bar that says what it does, the video as a strip, what was found on four Lanes and in words or JSON, as it comes. **Start** is there once all of it is done.
_Avoid_: analysis, progress dialog

**From scratch screen**:
"What is your video about?": the second screen of a new Project, after "From scratch": the user's own words, taps that add a beginning, a look or none, **Your files**, and **Start**. The Project opens there until it has a Scene.
_Avoid_: prompt screen, wizard

**Start**:
The one button that makes the film, for both ways in: it makes the user's AI ready when it is not (**Connect your AI**), then begins a **Run** with the film prompt. While it works the header has Stop in Export's place, and a line under the Stage says what the AI did last.
_Avoid_: generate, build

**Film prompt**:
What Start gives the Agent: where the KapeCut instructions are and which files hold what the user told, picked and dropped. Never a word of the user. It says that nobody can answer.
_Avoid_: Connect prompt (that one the user pastes, and it has the Agent ask)

**Style screen**:
"Pick how it moves": the wall of Templates in the editor's place, where the picked one and the one under the pointer play. Shows from the From scratch screen, where a look is optional, and from File > New from template.
_Avoid_: gallery, store, template picker

**Setup window**:
What KapeCut shows instead of the editor, on a launch where ffmpeg 4.4+ is missing and KapeCut has no build of it to fetch (Linux). Nothing opens until Re-check finds it. A missing Agent or browser is only named there and holds nothing back. About this computer, never a Project: not the Set-up state.
_Avoid_: onboarding, installer, wizard

**Getting ready**:
What KapeCut does before the first film on a computer: it fetches the Video tools and has them read a short video of its own, the **Video test** (ADR 0044). Its window shows each step, opens by itself on the first start and later only when something does not work.
_Avoid_: setup, requirements, onboarding

**Video tools**:
ffmpeg and ffprobe, in words for the user. The ones KapeCut fetches by itself into its app data folder (ADR 0020), or the user's own while those cannot be had. What needs them waits and goes on by itself.
_Avoid_: ffmpeg, codec, dependency (on screen; Settings > Setup names FFmpeg for its licence)

**Prompts to copy**:
The seven below are for a Project made with an AI program the user runs beside KapeCut, and for older ones. A film begun in KapeCut has a button that asks instead (**Request**).

**Connect prompt**:
The text the "Connect my AI program" button copies: where the KapeCut instructions are, the Project folder, the Session file to check, its Style when it has one, and what to ask the user first.

**Fix prompt**:
The text the Notes window's **Copy Prompt** copies: where the KapeCut instructions are, the Project folder, the Session file to check, fix-notes.md and the open Notes by number (never their text). The SCENE ERROR overlay's **Copy fix prompt** copies one for a Scene error: the same first lines, then the Scene file and the error text.

**Parts prompt**:
The text Scene > **Copy Parts prompt** copies, offered while some Scene has no Parts: where the KapeCut instructions are, the Project folder, the Session file to check, those Scenes, and that the Agent adds Parts without changing the drawing.

**Editable Parts prompt**:
The text Scene > **Copy Editable Parts prompt** and the Motion panel copy while some Scene has a Part that cannot be edited by hand, or no Parts: where the KapeCut instructions are, the Project folder, the Session file to check, those Scenes, and that the Agent makes their Parts editable, keeps every Frame the same picture, and says what could not be done. A film without Parts needs only this one, not the Parts prompt first.

**Restyle prompt**:
The text the Templates tab's **Restyle prompt** and Scene > **Copy Restyle prompt** copy, for a film with a Style: where the KapeCut instructions are, the Project folder, the Session file to check, the Style and the Scenes, and that the Agent redraws those Scenes and keeps the words, order, lengths, times, Parts, Notes and sound.

**Reference prompt**:
The text "Copy the prompt" copies once a Reference has its stills: where the KapeCut instructions are, the Project folder, the Session file to check, where the stills are, that only the look and motion are taken, and that the Agent stops after one sample Scene.

**Style prompt**:
The text the Save as Template window's **Copy prompt** copies for a film with no guide or no motion helper: where the KapeCut instructions are, the Project folder, the Session file to check, the Scenes, and that the Agent writes the missing files from them and changes no Scene.

**Setup prompt**:
The text the Setup window's **Copy Prompt** copies, while an Agent is found: each missing tool with its row's install command for this OS, for the Agent to run, then a Re-check. Each row also has its own **Run** button, which opens a terminal with the command typed in for the user to watch.

**Session file**:
`session.json` in KapeCut's app data folder, naming the Project open now. The Agent reads it to check it is working on that Project (ADR 0005).

**Agent status**:
What the header says beside the Crew's dock: "AI not connected", "AI active" or "AI idle", and "AI working" in its place while the Crew shows what the Agent saves. Connected once the Agent has written its handshake (`.kapecut/agent.json`); idle after the idle time with no activity in the Project or the app.
_Avoid_: Claude status, presence, online

**Idle time**:
How long without activity before the Agent status turns idle: 15 minutes by default, set in Settings as idle minutes (1 to 120).

**Settings**:
The app-wide options, in a panel File > Settings opens: General (the AI, idle minutes, the Live build, recent Projects), Appearance (the Theme), Setup (the encoder and tool checks) and Updates. Kept in `settings.json` in KapeCut's app data folder, beside the recent Projects list.

**Theme**:
The app's palette: Dark (the default), Light (cool grey-white), Coffee (cream and amber), Glass (dark, see-through to the desktop), or System (Dark or Light, whichever the OS uses, followed live). Set in Settings > Appearance. Scenes are not themed.

**Update**:
A newer published GitHub Release of KapeCut, found by the check at launch, every four hours after it, or by Check for updates in Settings > Updates. A small notice says so; Update now gets it and Restart to update puts it in place, on Windows and on the Mac. Where a Mac cannot, KapeCut copies the line that installs it and opens Terminal (ADR 0006).

**What's new**:
The list of all versions of KapeCut and what each brought, opened from the top bar, from `CHANGELOG.md` in the app. After an Update it opens once by itself with the versions since the last one. A dot on its button says that an Update is there.
_Avoid_: changelog, release notes (on screen)

**Message**:
A line over the foot of the window that tells why something did not happen, or what did. It moves the user nowhere. It goes when whoever said it says it is over, when another is said, when it is closed, or with the first press after there was time to read it; one about something that is still so, such as a file that cannot be read, stays.
_Avoid_: toast (that is a check that goes by itself), notification, alert

**Guide**:
The wide panel Crew > Guide opens, with two tabs. Steps: the whole way from New project to Export, for both ways in, each step naming its real button. Keys: the list of every key, which Crew > Keys opens. Opens by itself on the first launch only.
_Avoid_: tutorial, tour, onboarding

**Over the film**:
Words, a picture, a logo, a clip or a shape that lies over the whole film and goes on across its cuts, in a lane of its own on the Timeline (ADR 0031). It is a Part, but of no Scene.
_Avoid_: overlay, layer, track

**Ready look**:
A ready set of values for words, shapes or captions: font, colours, box, edge, and how it comes and goes. Each value can be changed after.
_Avoid_: preset, template, style (that is the film's)

**Undo**:
Taking back the newest edit the app made to the Project's film, or a hand edit of a Part the Agent changed: a Part moved, trimmed or put back, a Point of it added, moved or removed, hand edits put back, a sound moved, added, removed, trimmed, split, slipped, faded, muted, locked or its volume changed, a Scene trimmed, split, rolled, slipped, slid, moved, removed, pasted, held, turned off or on or given another speed, a **Join** added, changed or removed, Sound follows turned on or off, the Platforms picked, a Marker added, named, moved or removed. Edit > Undo names it ("Undo Move sound"); Redo makes it again. One drag or one held key is one edit. What the Agent changed since stays as the Agent has it. The list of edits ends when a Project opens. Notes, the Style and a deleted Scene are not undone. While text is typed, Undo is for the typing.
_Avoid_: history, revert

**Known Project**:
A Project folder KapeCut opens without a question: one it made, had open before, or was told is from somebody the user trusts. Any other is asked about once, before anything of it runs (ADR 0024). Kept in app data, never in the folder.
_Avoid_: safe, verified, trusted source

**Home**:
Where KapeCut opens when it knows a film: a new one first, then all of them, newest first, each with its **Still**. No Project is open there. The Home button and File > Home close the open one and go back (ADR 0034).
_Avoid_: dashboard, gallery, start page

**Still**:
The small picture of a film on Home, from the middle of its first Scene. Made by KapeCut, again after a change.
_Avoid_: thumbnail, cover, poster

**Recent Projects**:
The 8 newest films of Home, as File > Recent Projects and Settings list them. File > Remove from Recent Projects takes one off both; the folder is never touched. Only **Delete** on Home moves a film's folder to the trash.

**Mascot kit**:
The set of Pixel KAPE pictures (poses, mouth shapes, blinks) that Templates with a speaker draw, the mouth moving with the words.

## Relationships

- A **Project** has one **Design size** and one fps, and contains one or more **Scenes** in order
- A **Scene** has one or more **Strips**; its page is opened once
- A **Scene** has zero or more **Parts**, each on the **Lane** of its kind
- A **Project** has at most one **Style**, usually copied from a **Template**; changing it never changes a **Scene**
- A **Scene** is drawn as **Frames**, each picked by **Scene time**
- An **Export** produces one MP4 at one **Export resolution**
- A **Clip** has at most one **Voice**
- A **Scene** in which a **Voice** or **Voice recording** is heard has zero or more **Captions**, made anew from the words and never stored
- A **Project** is posted on zero or more **Platforms**; together they leave one **Safe zone**
- A **Note** belongs to one **Project** and has exactly one **Mark**
- A **Project** has zero or more **Audio files**, each placed in **Project time**
- A **Project** has zero or more **Markers**, each at one **Project time**
- The **Timeline** and the **Scenes grid** both show the same ordered **Strips**
- A **Scene** draws zero or more **Video files**, each at a time it derives from **Scene time**
- Removing a **Strip** from the **Timeline** deletes nothing: its page and its **Notes** stay
- Deleting a **Scene** moves its page to the trash and deletes the **Notes** whose **Mark** is on it or whose span starts in it; the last **Scene** of a **Project** cannot be deleted
- The **Library** shows what is in the **Project** folder; an audio file from the **Library** placed on the **Timeline** is an **Audio file**

## Flagged ambiguities

- "Render" was used for both drawing one Frame and producing the MP4. Resolved: **Export** is the MP4, render is one Frame.
- "Mark" was banned as a word for a Note. Resolved: a **Note** is the remark, a **Mark** is what it is pinned to.
- "Marker" named a Note's number on the Timeline. Resolved: a **Marker** is a moment the user marked and named; a Note has a pin.
- "Claude" named both the product and whatever AI the user runs. Resolved: the **Agent** is any tool the user runs; "Claude" only for Claude Code itself.
- "Light" named the cream theme and "Glass" the cool grey one. Resolved: cream is **Coffee**, cool grey is **Light**, **Glass** is the see-through one.
- A Note's span was "Scene time". Resolved: spans are in **Project time**, so one span can cross a cut. It still follows its start Scene when Scenes are re-ordered (ADR 0003, #48).
