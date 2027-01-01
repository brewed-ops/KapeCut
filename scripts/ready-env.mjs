// Every e2e and shot launch gets past the Setup window (#89) without touching the real home: this points USERPROFILE /
// HOME at a temp home holding a copy of skills/kapecut, and puts a dummy codex and claude on PATH (CI has no Agent; the app only
// looks for one, and any Agent passes, ADR 0008). ffmpeg and Chrome or Edge come from the machine. Launches spread
// process.env, so they all inherit it. Playwright runs it as globalSetup (its return is the teardown);
// launch.mjs calls it for the scripts.
// It also holds one lock per repo (in the git dir every worktree shares), so parallel agents' Electron runs queue
// instead of starving the machine into false timeouts.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tempRoot from './temp-root.mjs'

const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

// shortcut: two waiters taking over the same dead lock at once can both run; fine for a dev-machine queue.
export function holdLock(file, log = console.log) {
  for (let said = false; ; ) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' })
      return () => rmSync(file, { force: true })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
    let pid = 0
    let old = false
    try {
      pid = Number(readFileSync(file, 'utf8'))
      old = statSync(file).mtimeMs < Date.now() - 2 * 3600_000 // its pid may now belong to another process
    } catch {} // released between the two calls: try again
    // An empty file (pid 0) is a holder that has not written yet: wait. Junk or a dead or old holder: take it over.
    // The holder started this script (the Template checker's e2e runs template-clip.mjs): it waits for us, so go on under its lock.
    if (pid && String(pid) === process.env.KAPECUT_E2E_LOCK) return () => {}
    if (!Number.isInteger(pid) || (pid && (!alive(pid) || old))) rmSync(file, { force: true })
    else {
      if (!said && pid) log(`Waiting for another KapeCut e2e or shot run to finish (pid ${pid}, ${file})`)
      said ||= !!pid
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)
    }
  }
}

export default function readyEnv() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const gitDir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()
  const release = holdLock(resolve(root, gitDir, 'kapecut-e2e.lock'))
  process.env.KAPECUT_E2E_LOCK ??= String(process.pid) // for the scripts this run starts
  const dropTemp = tempRoot()
  const home = mkdtempSync(join(tmpdir(), 'kapecut-home-'))
  cpSync(fileURLToPath(new URL('../skills/kapecut', import.meta.url)), join(home, '.claude', 'skills', 'kapecut'), { recursive: true })
  const bin = join(home, 'bin')
  mkdirSync(bin)
  // First on PATH, so no launch asks the user's real ones about their sign-in (Settings does, #112). Signed out: an empty .cmd
  // would answer every question with yes on Windows, and Start then runs it.
  for (const agent of ['codex', 'claude', 'agy'])
    writeFileSync(join(bin, process.platform === 'win32' ? `${agent}.cmd` : agent), process.platform === 'win32' ? '@exit /b 1\r\n' : '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  process.env.USERPROFILE = process.env.HOME = home
  process.env.PATH = bin + delimiter + (process.env.PATH ?? '')
  process.env.KAPECUT_DUMMY_BIN = bin // a PATH of only this: an Agent found, ffmpeg missing (the Setup prompt)
  process.env.KAPECUT_GUIDE_SEEN ??= '1' // the Guide's first-launch open never covers a spec's window (guide.e2e.ts tests it)
  process.env.KAPECUT_TRUST ??= '1' // nor the question about a folder KapeCut does not know (trust.e2e.ts asks it)
  process.env.KAPECUT_READY ??= '1' // nor the window that gets KapeCut ready (ready.e2e.ts opens it)
  // No test and no shot fetches the real video tools (#121): a computer without a good ffmpeg finds "no internet" here.
  process.env.KAPECUT_TOOLS_SOURCE ??= JSON.stringify({ version: 'none', addresses: ['http://127.0.0.1:9/none'], bytes: 1, unpacked: 1, sha256: '', files: { ffmpeg: '', ffprobe: '' } })
  // Nor what hears speech (#120): some 580 MB.
  process.env.KAPECUT_SPEECH_SOURCE ??= JSON.stringify([{ name: 'engine.cjs', addresses: ['http://127.0.0.1:9/none'], bytes: 584_000_000, sha256: '' }])
  // Nor what cuts out the speaker (ADR 0033): 65 MB.
  process.env.KAPECUT_CUT_OUT_SOURCE ??= JSON.stringify([{ name: 'none', addresses: ['http://127.0.0.1:9/none'], bytes: 65_000_000, sha256: '' }])
  process.env.KAPECUT_HIDDEN ||= '1' // no window on screen, no focus steal (#91); KAPECUT_HIDDEN=0 shows them for debugging
  return () => {
    dropTemp()
    release()
  }
}
