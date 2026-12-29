// Screenshots of a film in the making (#118). Usage: npm run build && node scripts/shot-build.mjs [outDir]   (default: test-results/build)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (min): first (what is to come), grows, asked (what waits), ready (with a fault), answers,
// changing, answered (a long answer) and read-all.
// The Agent is the stand-in; no account is used.
import { _electron as electron } from '@playwright/test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'
const out = resolve(process.argv[2] ?? 'test-results/build'); mkdirSync(out, { recursive: true })
delete process.env.ELECTRON_RUN_AS_NODE
const dropEnv = readyEnv()
const root = mkdtempSync(join(tmpdir(), 'kc-ui-')), [dir, bin, user] = ['Slow Coffee', 'bin', 'user'].map((n) => (mkdirSync(join(root, n)), join(root, n)))
if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${resolve('src/main/stand-in-agent.mjs')}" %*\r\n`)
else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${resolve('src/main/stand-in-agent.mjs')}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
const app = await electron.launch({ args: ['.', `--user-data-dir=${user}`], env: { ...process.env, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film', KAPECUT_PROJECT: dir } })
const page = await app.firstWindow()
const shoot = async (name) => { for (const [s, w, h] of [['big', 1280, 900], ['min', 1000, 600]]) for (const theme of ['dark', 'light']) { await page.setViewportSize({ width: w, height: h }); await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme); await page.waitForTimeout(250); await page.screenshot({ path: join(out, `${name}-${s}-${theme}.png`) }) } }
const put = (f, t = '') => writeFileSync(join(dir, f), t)
try {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15000 })
  await page.locator('#brief-notes').fill('slow coffee'); await page.locator('#scratch-start').click()
  await page.locator('#run-stop').waitFor()
  put('.kapecut/plan.json', JSON.stringify({ version: 1, scenes: [{ file: 'first-pour.html', seconds: 2, says: 'The first cup' }, { file: 'b.html', seconds: 3, says: 'Beans fall in the grinder' }, { file: 'c.html', seconds: 2.5, says: 'A friend sits down' }, { file: 'd.html', seconds: 3, says: 'Opening day' }] }))
  await page.locator('#to-come-first > li').first().waitFor(); await shoot('first')
  put('go-on.txt'); await page.locator('#to-come > li').first().waitFor()
  await page.locator('#ask-text').fill('make the words bigger'); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  await shoot('grows')
  await page.locator('#ask-past').click(); await shoot('asked'); await page.keyboard.press('Escape')
  put('stubborn.txt'); await page.locator('#ask-text').fill('put it at the edge'); await page.keyboard.press('Enter')
  put('end.txt'); await page.waitForFunction(() => /ready/.test(document.querySelector('#run-text').textContent), null, { timeout: 40000 }); await page.waitForTimeout(600)
  await shoot('ready'); await page.locator('#ask-past').click(); await shoot('answers'); await page.keyboard.press('Escape')
  const long = 'make every word in the first Scene warmer, and tell me at length what you did to each of them, and why it is so '.repeat(3).trim()
  await page.locator('#ask-text').fill(`${long} wait`); await page.keyboard.press('Enter'); await page.waitForFunction(() => /changing/.test(document.querySelector('#run-text').textContent)); await shoot('changing')
  put('go-ask.txt'); await page.locator('#run-all').waitFor(); await shoot('answered'); await page.locator('#run-all').click(); await shoot('read-all')
} finally { await app.close(); dropEnv(); rmSync(root, { recursive: true, force: true, maxRetries: 5 }) }
