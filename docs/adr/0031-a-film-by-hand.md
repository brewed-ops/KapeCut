# 0031 A film by hand, without an AI

**Why.** KapeCut could change a film only after an AI had made one. Somebody with three clips, two photos and a song had nowhere to put them, and somebody
whose AI usage ran out had nowhere to go on. All of the editor has to work with no account, no words and no internet.

**One film, one way to draw it.** There is no second kind of film. What a hand makes is a Scene, a Strip, a sound, a Part or a hand edit as before, so Play, Export,
Undo, the final check and an AI that is asked later need no rule of their own for it.

## Clips and photos are Scenes KapeCut writes

- Each clip or photo put in gets **a page of its own** (`src/main/own-page.ts`), under its own name, with two Parts: `ground`, and `clip` or `photo`. Everything about it is a value of these: its box, which
  piece shows (`zoom`, `panx`, `pany`), mirrored (`flip`), turned. The buttons (Fill, Fit, Fit with soft sides, Left, Right, Mirror, slow moves) only set values, so all of them are hand edits.
- A page per clip and not one page for all: every edit of a Strip then works on it as it is.
- **The soft sides** are the picture itself, drawn very small and then large. A blur of the browser costs 5 to 10 ms a Frame at full size and is not the same on every graphics card.
- A photo page is long, and its Strip says how much shows: 4 s. A slow move is Points, so it can be changed as any other.
- A clip's voice goes in tied to it (ADR 0017). The first files make the film, so there is nothing before them to undo; after that a whole drop is one step. Undo leaves the pages in the folder, under "Not in the film".

- **Swapped for another** (`src/main/swap.ts`), the new one gets a page of its own in the same Strip: from the same moment on, as long, as fast, with its join, its loudness and the hand edits, and it fills the film the
  way the one before did, at its own shape. A shorter one makes the film shorter. Project.json and edits.json change in one step.

**An hour in one clip.** A 65 minute clip of 3 GB, on an Apple M5: before, a cut took 2.8 to 3.6 s and 4 s of play showed 55 of 116 pictures. The time went into drawing the whole wave
and into decoding all of the voice. Now waves are drawn where they are seen, and of a piece longer than 10 minutes the 2 before and 6 after the playhead are decoded. A cut takes 0.5 to 1.0 s and play misses no picture.

## Things over the film

Words, pictures, a logo, clips and shapes are a list `over` in `project.json`, in Project time, the last one in front:

```json
"over": [{ "id": "words-1", "kind": "words", "text": "Big title", "from": 0, "to": 3, "x": 76, "y": 596, "w": 928, "h": 420, "font": "Archivo Black" }]
```

- **Drawn by one page of KapeCut's own** (`kc-over.html`), which gets them just as a Scene gets its captions (ADR 0023) and draws them with the same `kc-parts.js`. That page lies over the Stage, and the Export lays it over each Frame last. So
  they have Points, a frame to drag, Undo and the user's values winning, all from what was there. Hand edits of them are in `edits.json` under `over`.
- **They are in Project time**, as a logo or a title goes on through a cut. With Sound follows on they move with the film as sounds do, by the one rule for all of Project time (`src/renderer/timeline/following.ts`), times set by hand included. A film without the key opens no such page and draws nothing more.
- **A look is only values** (`src/renderer/over/looks.ts`): font, colours, edge, shadow, box, the way in and out. Each can be changed after, and the tile's preview is drawn by the code that draws the film.
- **Fonts** are those that came with KapeCut's templates already, all under the SIL Open Font License, texts in `resources/licences/fonts`. Only this page and a film whose captions have a `look` get them, so letters in older Scenes stay as they were.
- `kind` marks what is KapeCut's own: only those have the style values, as a Scene may use such names for things of its own.

ADR 0023 turned down "a layer over the whole film", because the user could not touch it and the Export would need to know of it. Both were built here. Captions stay in their Scenes: they follow the voice through every cut there without a rule of their own.

Considered: each thing cut into a Part in every Scene it goes over. A cut would have to share out its Points and its way in, and two Scenes in a join would show it twice.
Considered: words written into the Scenes. An AI that changes a Scene would have to keep them, and a photo's page would no longer be only that.

## Captions by hand

`captions` also takes a `look` (`box`, `outline`, `word`, `lit`, `tile`, `big`), a `size`, and `lines`, which says where the user split, joined or took out a line, by the time its first word has in its sound file. So a
correction stays with what is said through any cut. Without `look` they are drawn as they always were. Words a user writes anew are lit by their length, as nobody heard them.

## Sound

- **Another speed.** ADR 0017 refused it. A sound with `paced` now goes along: `ffmpeg` makes a copy at that speed, as high as before, once, in `.kapecut/paced`, and the app and the Export both play that file.
  Of clicks a second apart none was off by more than 22 ms at 1.5 to 4 times, 53 ms at half and 133 ms at a quarter of the speed. Films from before have no `paced`, and stay silent there.
- **Louder than recorded**, up to 3. Only then does the whole film go through a limiter: `alimiter` in the Export, the same rule in the app (`public/kc-limiter.js`). A test holds the two together, sample by sample.
- **Soft ends.** A voice put in by hand has `soft`: 10 ms in and out where it is cut, and none where it goes on in the next Strip.
- **A clip over the film** brings its voice as a sound of its own, in the same step. It is not tied: a voice is tied to a Scene, and the clip lies in none. Picked together the two move together.
  Trimmed, the clip loses its own beginning or end (`start`, a hand edit) and a voice in step with it is cut along, in the same step; trimmed back out, both have it again.
- **Off its clip.** The voice becomes a sound in Project time where it is heard, and is no longer tied.

## Not taken

- `drawtext` and `overlay` of ffmpeg: a second way to draw a film.
- New dependencies: none.
