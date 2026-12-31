# 0006 Updates come from published GitHub Releases; KapeCut tells the user, and the Mac swaps itself

**The Release is the update channel.** A `v*` tag drafts a Release with the two installers, Windows and Mac, and their update feeds
(`latest.yml`, `latest-mac.yml`, written by electron-builder's `publish: github`). There is no Linux build. The owner
publishes the draft by hand. `electron-updater` in the app reads the latest published Release of `brewed-ops/KapeCut`
without a token, so it sees nothing while the repo is private or the Release is still a draft. No token ships in the
app: anyone could read it out of the install folder.

**The Release is also the trust.** The installers are unsigned, so the updater checks only HTTPS and the sha512 in the
feed, which comes from the same Release. Whoever can publish a Release of the repo (a leaked token, a bad workflow run)
ships code every installed copy runs on Restart to update. Publishing stays a manual step, and code signing would
close it.

**KapeCut says that a version is out.** A quiet check runs at launch and every four hours while KapeCut stays open. A newer version brings one small notice in the window:
its name, the first three things that are new, Update now, Later and See all. It waits while a film plays, an Export or the AI runs, something is dragged or a panel is
open. Later is quiet about that version until the next launch after a day, and a dot stays on What's new in the top bar. A quiet check that fails says nothing outside
Settings > Updates, which shows every state. What was said and when is in `updates.json` in app data.

**Nothing downloads without a click, and nothing is cut off.** On Windows (NSIS), Update now downloads, and Restart to update installs and opens KapeCut again. Quitting
does not install a download on its own. Main refuses the restart while an Export, the AI, a study, a sign-in or a copy of files runs. The film is on the disk all the time;
words typed and not sent yet are the one thing a restart would lose, so the page asks for them first.

**The Mac swaps itself, since 0.2.0.** The app is ad-hoc signed, and Squirrel.Mac only swaps in an app signed with an Apple Developer ID. So KapeCut does it
(`src/main/mac-update.ts`):

1. It gets the universal dmg the feed names, over HTTPS, and holds it against the size and SHA-512 of `latest-mac.yml`: the trust Windows has too.
2. It copies the app out, into a hidden folder beside the installed one, without the quarantine mark, as the Terminal line does. There it must be KapeCut, of that
   version, with a whole ad-hoc seal, for this macOS or an older one. Up to here the installed app is not touched.
3. On Restart to update a small script, a constant of the app, waits until KapeCut has closed. It renames the old app aside and the new one into its place, two renames in
   one folder, opens it, and removes the old one once the new one runs. When a step fails, the old one goes back and opens, and says at its launch that it did not work.

Only a power cut between the two renames would leave the app under its hidden name (`.KapeCut-old-...`), and the Terminal line then installs it again.

**The Terminal line stays the way out.** KapeCut copies it and opens Terminal, where the user pastes it: when the swap failed, and where it cannot be done, which KapeCut
finds out before it offers it. That is an app opened from the disk image or in the hidden copy macOS makes of a quarantined one, and an account that may not write in the
folder KapeCut is in. While another user of the Mac has the same KapeCut open, the restart is refused. The line is fixed in main; nothing of it comes from the page or the feed.

**What is new has one source**, `CHANGELOG.md` (`docs/agents/release.md`). It is in the app, so What's new works without internet. The notes of a version that is not
installed come from the feed: text from outside, cut to a length and shown as plain text, with no HTML and no links. Notes in HTML, which the updater takes from the
Release page when the feed has none, are not shown.

**e2e uses a local feed.** An unpackaged app with `KAPECUT_UPDATE_CONFIG` set reads that file as its
`dev-app-update.yml` (a generic provider on a local server). A packaged app ignores it.

Considered: a token in the app to read the private repo (leaks it), a separate public repo for Releases (one more repo
to keep in step, until this one goes public anyway), a paid Apple Developer ID for updates by macOS' own way (not for now,
2026-11-24), and running `install.sh` from the app without Terminal (a script from the web, run unseen).
