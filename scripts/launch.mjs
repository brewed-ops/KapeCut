// The one place a script starts the app; the e2e do it through src/e2e/launch.ts. Loading it takes the computer: the lock, a home and
// a temp folder of its own, the dummy Agents (ready-env.mjs), before a line of the script runs. All of it goes back when the script ends,
// also by an error, so a script removes nothing it made in the temp folder.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
process.on('exit', readyEnv())

/**
 * The app on a Project folder, '' for none. userData: left out, a new one, so the last Project never reopens and the real list stays as it is.
 * env: over this process's. args: more flags. exe: another build than this folder's. more: as Playwright's launch takes it.
 */
export const launch = (project, { userData = mkdtempSync(join(tmpdir(), 'kapecut-user-')), env, args = [], exe, ...more } = {}) =>
  electron.launch({ ...(exe && { executablePath: exe }), args: [...(exe ? [] : ['.']), `--user-data-dir=${userData}`, ...args], env: { ...process.env, KAPECUT_PROJECT: project, ...env }, ...more })
