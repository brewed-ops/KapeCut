# e2e: driving the built app

`npm run e2e` builds, then runs Playwright `_electron` over `src/e2e/*.e2e.ts` (`playwright.config.ts`). It tests the
build only. Filter by file path (`npx playwright test src/e2e/logo.e2e.ts`): a bare word matches the full path, so a
worktree whose name holds the word runs every file. `KAPECUT_HIDDEN=0 npm run e2e` shows the windows. A test that
is flaky locally and fails on CI is a real bug, not noise.

## Launching

Every spec launches through `launch(opts)` in `src/e2e/launch.ts`, which returns `{ app, page }`:
`launch({ project?, userData?, env?, waitForExport? = true, realSize?, onLaunch? })`. It passes args `'.'` plus
`--user-data-dir` (a temp folder removed on close, unless you pass `userData` to keep one across launches), env
`{ ...process.env, KAPECUT_PROJECT: project, ...env }`, and waits 15 s for Export to enable. Pass
`waitForExport: false` for a launch with no Scenes to open. The page is 1280 x 900 on every machine, as a CI screen
is smaller than yours; a test of another size sets it with `page.setViewportSize`, one of the real window passes `realSize: true`. `onLaunch(app)` runs before the window: stubs such as
`answerSave(out)` for the save dialog, and stderr listeners. A script launches through `launch(project, opts)` in
`scripts/launch.mjs`, which also takes the lock and readies the computer when it is loaded, and gives all of it back when the script ends.
`src/e2e/launch-env.test.ts` (Vitest) fails on any other file that starts Electron.

- The fresh `--user-data-dir`: the app opens on Home with the films of `<userData>/recent-projects.json` (ADR 0034), and a temp
  folder keeps the real list untouched. `KAPECUT_PROJECT` wins over that list; `''` with a fresh folder opens none.
- `scripts/ready-env.mjs` gets every launch past the Setup window: a temp `USERPROFILE` / `HOME` holding
  `skills/kapecut`, a dummy `codex` and `claude` on `PATH` (any Agent passes, ADR 0008; the real ones are never asked), `KAPECUT_GUIDE_SEEN=1` (the Guide's
  first-launch open would cover every fresh profile; `guide.e2e.ts` passes `''` to test it) and `KAPECUT_HIDDEN=1`
  unless set. Playwright runs it as globalSetup; `scripts/launch.mjs` calls it. ffmpeg 4.4+ and Chrome or Edge come from
  the machine. It also sets `KAPECUT_TOOLS_SOURCE` to a dead address, so no test or shot fetches the real video tools
  (ADR 0020). `standInTools` (`src/main/stand-in-tools.ts`) serves this machine's own; add `ignoreOwn: true` to act as a
  computer without them, or pass `{"none":true}` to get the Setup window.
  `KAPECUT_TRUST=1` opens every folder without the question of ADR 0024; `trust.e2e.ts` passes `''` to test it.
  `KAPECUT_SPEECH_SOURCE` is the same for what hears speech (ADR 0023): `standInSpeech` (`src/main/stand-in-speech.ts`) says fixed words for any sound that is not silent. `standInSpeech(undefined, true)` hears somebody only where the sound is loud, for a film with real pauses.
  `KAPECUT_CUT_OUT_SOURCE` is the same for what cuts out the speaker (ADR 0033): `standInCutOut` (`src/main/stand-in-cut-out.ts`) takes every red pixel for the person.
  `KAPECUT_VOICE` is the same for what speaks a film (ADR 0030): JSON with `address`, of `standInVoice` (`src/main/stand-in-voice.ts`), and `key`, for a film with a real voice that no window asks about.
  `KAPECUT_WEB` is the web of the user's AI (ADR 0037): JSON with `"coffee.test": "127.0.0.1:<port>"`. With it no other name is found.
- `readyEnv()` also holds `kapecut-e2e.lock` in the git dir every worktree shares, so runs from parallel agents
  queue ("Waiting for another KapeCut e2e or shot run") instead of starving each other into timeouts. A crashed run's
  lock is taken over once its pid is gone. Run the specs your change touches, and name them in the pull request's text, `E2E: pick-model key-ai`: CI runs only those, on Windows and Mac. Without the line it runs all, for a change to the ground they share. An edit to `skills/kapecut/SKILL.md` touches
  `skill-final-check.e2e.ts`, which runs the skill's checker (`skills/kapecut/check-scenes.mjs`) as the Final check names it.
- Temp files: every run, Vitest's too, points `tmpdir()` at one folder of its own, `kapecut-tests-??????`, and removes it at the end
  (`scripts/temp-root.mjs`). A test need not remove what it made there. The next run sweeps what a killed one left, after a day.
- A new config that starts Electron deletes `ELECTRON_RUN_AS_NODE` at its top, as `playwright.config.ts` does. With it set, every test
  fails in 0.3 s with "Process failed to launch!".
- A launch runs the Setup checks before the editor, which is why the helper waits 15 s. Give any other first UI wait
  15 s too, and the wait for an Export's first Frames: it starts with the same ffmpeg checks, and away from the
  Design size it opens each Scene again. Under parallel load, rerun a launch timeout alone before blaming the change.

## A slower computer

CI's Macs are several times slower than yours, and some bugs show only there. After a change to how Scenes load, reload or play, run the specs it touches
once more with `KAPECUT_SLOW=4` before the first push. `src/e2e/waits.test.ts` (Vitest) flags a file read right after an action.

A test that fails twice on CI is run on the old code and the new, in turns on one runner, before anyone calls it the runner's fault.

## When a test fails

Each launch traces itself (`use.trace` never sees an Electron context). A failed or timed-out test leaves
`test-results/<test>/launch-<n>-trace.zip` (actions, DOM snapshots, renderer console; no screencast) and
`launch-<n>.png` (the window at close, or when a timed-out test ends); a passing test leaves nothing
(`preserveOutput: 'failures-only'`). Open one with `npx playwright show-trace <zip>`.
On CI, a red `check` uploads `test-results` as `e2e-results-<os>-<part>`:
find its id with `gh api repos/brewed-ops/KapeCut/actions/runs/<run>/artifacts --jq '.artifacts[] | "\(.id) \(.name)"'`,
then `gh api repos/brewed-ops/KapeCut/actions/artifacts/<id>/zip > e2e.zip` (`gh run download` sometimes fails on the
blob host).

## Setup state

- "Installed since launch": set `process.env.PATH` in main through `app.evaluate`, under the key `process.env`
  already has (Windows: `Path`).
- The Update skill question is `dialog.showMessageBox` in main: stub it as the specs stub `showOpenDialog`.

## Hidden windows

`KAPECUT_HIDDEN=1` makes the window see-through, click-through, a tool window (no taskbar or Alt+Tab entry) and shown
without focus. Why it stays shown and on screen: the comment above it in `src/main/index.ts`.

- Only `window.e2e.ts` takes focus, since menu accelerators need it: `focus()`, then poll `isFocused()` before
  `sendInputEvent`.
- What the OS mouse hits: user32 `WindowFromPoint`, as in `hidden.e2e.ts`. Call `setAlwaysOnTop` first, or the
  check passes on whatever covers the window.

## Window size

- The CI runner's screen is smaller than a local one: a test without `setViewportSize` gets a narrower window, and
  fixed pixel drags fall short. Reproduce with `page.setViewportSize({ width: 1024, height: 768 })` on that test.
- After `page.setViewportSize`, `BrowserWindow.setSize` no longer changes the page (emulation pins it). Test or shoot
  the minimum window first, or set the viewport to the minimum (1000 x 600, `minWidth` / `minHeight` in main).
- After `page.setViewportSize`, wait for the Timeline to refit (the track fills the view) before measuring it, as
  `withApp` does: a box read at once is off by the old width (#29, a third of 1280 - 1024 px on macOS CI).
- CI fonts render wider than local: leave slack in the narrowest layout and hide labels before they touch.
- Shots go through the shot scripts (`docs/agents/workflow.md` step 3), never a one-off: `playwright test` empties
  `test-results/`, and a script outside the repo cannot import `@playwright/test`.
- Shoot a plain state of a window (nothing on a timer) before any timed state such as a toast: a window's first shot
  takes about 3 s, longer than `HOLD` (`src/renderer/dom.ts`), and the plain shot warms capture
  (`setup-window-prompt` in `scripts/shot-states.mjs`).
- The README image is `npm run shot:readme`, its film and moving preview `npm run film:readme` (`scripts/readme-shot.mjs` on the
  demo Project from `scripts/replay-demo.mjs`, a film about KapeCut in 16:9). The raw footage for the demo film is
  `npm run footage:demo -- <out> <clip.mp4>` (`scripts/demo-footage.mjs`: a UGC edit of a talking-head clip from
  `scripts/ugc-demo.mjs`, then the Lumen ad, recorded at 2x with each step's time and boxes). Never commit the clip.
  The packaged app: `npm run dist`, then `npm run smoke:packaged`. It ignores every `KAPECUT_` variable but `KAPECUT_HIDDEN` (`src/main/switches.ts`).

## Assertions that hold

- Reload-safe polls: anything that reloads the page (Project switch, a fixed `project.json`) ends its probe in
  `.catch(() => null)` inside `expect.poll`, because poll does not retry "Execution context was destroyed". The same
  holds for any probe that throws (an element not there yet): poll fails at once instead of retrying.
- Test a scroll with `page.mouse.wheel` over the box: script scrolling (`scrollIntoView`, `scrollTop`) moves even an
  `overflow: hidden` box, so it passes on a box the user cannot scroll (`guide.e2e.ts`).
- Proving something does NOT happen needs a signal from the code that defers it, never a fixed wait and never a race
  on the progress %. Model: the Export test in `export.e2e.ts` holds the Export on a gated Frame (`openGate`), saves
  `project.json`, waits for "saves apply after Export", then asserts the title is unchanged.
- Write an exported MP4 outside the Project folder, or the Export's scratch files arrive as saves first.
- Exported pixels: `pixelAt` in `export.e2e.ts`. The crop stays even: `crop=1:1` fails on yuv420.
- A test that proves "every control follows a token" checks again after mutating the token: a control hardcoded at
  today's value passes the first check.
- A button whose click closes the window: its `:active` repaint can make Playwright's click reject with "has been
  closed". Allow only that error and assert the close event (`window.e2e.ts`).
- Press tests read computed `scale` / `filter` during a raw `mouse.down()`, with a capture click blocker so Export
  and copy do not fire (`motion.e2e.ts`).
- Anything about the taskbar icon: copy `logo.e2e.ts` (user32 `SendMessage` WM_GETICON + `GetSystemMetrics`).

## macOS

CI runs the suite on `macos-latest` too (the Windows-only `hidden` and `logo` specs skip there), and on a private
repo a Mac round is billed at 10x: the local run of the specs your change touches (Launching) is what keeps Mac
rounds to one. Key presses: `src/e2e/mac-keys.test.ts` flags `Control+`, `Meta+`, `Home` and `End`, each with its
Mac-safe key.

- Paths the app reports from `tmpdir()` are realpaths (`/var` is `/private/var`): compare against
  `realpathSync(dir)` (`connect.e2e.ts`, `notes.e2e.ts`).
- Menu shortcuts: on a Mac, `webContents.sendInputEvent` never reaches the native menu, and the menu bar stays even
  on a frameless window. On darwin, assert the item exists through `Menu.getApplicationMenu()`
  (`window.e2e.ts`).
- `MenuItem.role` comes back lowercase: compare against `toggledevtools`.
- A radio the app switches back at once (a failed save): `.click()` it, as `.check()` throws "did not change its
  state" (`settings.e2e.ts`).

## Prove it red

The red-first rule (`CODING_STANDARDS.md`) runs as a mutation loop: a script in `.scratch/` applies
one source mutation at a time (assert it matches exactly once), runs `npx electron-vite build` and
`npx playwright test <file> -g <name>`, prints RED or GREEN, and restores the file in `finally`.

A mutation or rename done with sed: grep the file's imports first, as a new name can collide with a dependency's
export.

## Vitest with real tools

- Every `execFileSync('ffmpeg')` gets a `timeout`: it is a sync call, so Vitest's own timeout cannot stop a run
  that never ends (`src/main/mix.test.ts`).
- Audio levels: `volumedetect` after `atrim`. A lavfi sine peaks at -18 dBFS; ffmpeg's own mono to stereo upmix is
  -3 dB, so `mix.ts` sets its own `pan` to match WebAudio.
- Windows: `rename(tmp, file)` over a file another process has open fails with EPERM, and a test polling
  `readFileSync` on that file is that process. Temp-then-rename writes go through `src/main/owned-writes.ts`, which
  retries on EPERM / EBUSY / EACCES.
- Windows reads fail the same way: a file another process holds for a moment is a 500 from `/project/`, so the page's
  `readNotes` (`src/renderer/notes/notes.ts`) asks again too. To reproduce one, hold the file from PowerShell:
  `[IO.File]::Open(path, 'Open', 'Read', 'None')` (#137).
