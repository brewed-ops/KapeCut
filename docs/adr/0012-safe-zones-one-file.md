# 0012 Safe zones: one file of numbers, shown as a guide

A 9:16 film is posted under an app's own buttons and captions. The user picks the Platforms; KapeCut can shade what they
cover, and the Agent keeps text, logos and faces out of it.

**One file holds the numbers: `skills/kapecut/safe-zones.mjs`.** The app bundles it (`src/renderer/zone/zone.ts`), the final
check imports it, and SKILL.md sends the Agent to it instead of repeating a number. Like `read-parts.mjs` (ADR 0009) it is
plain JS without imports, because the final check runs on the user's machine with Node alone. Each Platform carries its
source and the date it was read. Facebook Reels is marked `secondHand`, and the picker says so: Meta's own page for it did
not open (tried again on 2026-12-29).

**A guide, never a promise.** The Platforms publish these numbers for ads and none for a normal post. So a text under a
covered place is a warning in the final check and a mark on the Stage, and never fails a Scene. Only `type` Parts with a
`box` are checked: a picture or a ground belongs under the buttons too.

**With several Platforms the zone is what all of them leave free**, and it is not always a box: TikTok covers more of the
right side from y 840 down, and that step is drawn and checked as it is.

**The choice is `platforms` in project.json**, a list of ids, so the Agent reads it where it reads the rest. Main writes it
as it writes `audio` (ADR 0004). Left out means nobody was asked yet (an older Project); `[]` means none. An id KapeCut does
not know is refused by name, like any other bad key.

**Only the user's own toggle shows it, and it is off at first.** It used to be on when a Project opened and to come on with a pick. A user
who had said where the film goes then saw lines and a veil over it, and took them for a part of the video. So a Platform is picked
without anything being drawn, and one on/off, "Safe zone", turns the zone on: beside the Stage, in the picker, in the Scene menu and
on S, all the same state. Nothing else does, not a Part that is moved and not the open picker. With no Platform picked it opens the picker, and
shows from the pick made there. The choice is the user's and not the film's, so it is kept in the Settings (`safeZone`), for every
Project and the next launch. While it shows, a label at its edge says "Safe zone - not in your video".

**It is never in the film.** The zone is an element of the editor's page over the Scene's frame. Thumbnails, Note pictures
and the Export read the Scene's own canvas, which has nothing of it.

**Only 9:16.** The numbers are given for a 9:16 film that fills the screen. For any other shape the picker says so instead
of showing a zone that is wrong.

**YouTube is a Platform without numbers** (#113). It sets a wide film, for which none are published, so `safe-zones.mjs` lists
it apart (`WIDE_PLATFORMS`): project.json may name it, and the app and the check draw and check nothing for it.

Considered: the numbers in SKILL.md (the app and the check would hold copies that drift); one box for all apps (it is what
the old line of numbers did, and it matched none of them); drawing the zone in the Scene (it would be exported).
