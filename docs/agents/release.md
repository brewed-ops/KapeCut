# A new version

What is new is written once, in `CHANGELOG.md`. The app, the update feed and the Release page all take it from there.

1. Raise `version` in `package.json` and `package-lock.json`.
2. Write its part at the top of `CHANGELOG.md`: `## <version> - <date as 2026-12-31>`, then a line for each thing that is new. A unit test fails while it is missing.
   - A line starts with what it is in a few **bold** words, then says more: `- **Share your look as a pack.** Save a film's look as a Template...`
   - The most important line comes first. The notice "KapeCut 0.3.0 is out" shows the bold words of the first three.
   - A version that brings much has a `### ` heading for each thing, a few words, and one to four lines under it. The notice then shows the first three headings.
     A branch that joins such a version adds its own heading with its lines, in the place its weight gives it, and changes no other.
   - Say what people can do now, for who is not technical. No install text, no numbers of issues, no names of people. A link loses its address in the app, so write none.
3. `npm run dist` packs `CHANGELOG.md` into the app (What's new, also without internet) and puts the lines of this version in `latest.yml` and `latest-mac.yml` as
   `releaseNotes`. The copies of KapeCut that are out there read them from there.
4. The `v*` tag drafts the Release. Give its page the same words, with how to install under them:
   `node scripts/release-notes.mjs --page | gh release edit v<version> --notes-file -`
5. The owner publishes the draft by hand. From then on every KapeCut tells its user (ADR 0006).

Do not rename the files of a Release: the Mac takes the one that ends in `-universal.dmg`, and the feed names each by its size and SHA-512. After publishing, do not
change a line in the feed only: raise the version.
