import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { bundleOf, cannotSwap, layBeside, leftBeside, openElsewhere, swapOnceClosed, type Dmg } from './mac-update'

const folder = () => realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-swap-')))
const started: ChildProcess[] = []
afterAll(() => started.forEach((p) => p.kill('SIGKILL')))
delete process.env.KAPECUT_HIDDEN // its flags are for the real `open`; each test file has a process of its own

/** A stand-in KapeCut.app. runs: its program stays open for a minute; else it ends at once, as an app that cannot start. */
function appIn(dir: string, version: string, { runs = true, id = 'com.brewedops.kapecut', needs = '13.0' } = {}) {
  const app = join(dir, 'KapeCut.app')
  mkdirSync(join(app, 'Contents/MacOS'), { recursive: true })
  mkdirSync(join(app, 'Contents/Resources'))
  cpSync(runs ? '/bin/sleep' : '/usr/bin/true', join(app, 'Contents/MacOS/KapeCut'))
  writeFileSync(join(app, 'Contents/Resources/version'), version)
  writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>KapeCut</string><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleShortVersionString</key><string>${version}</string><key>LSMinimumSystemVersion</key><string>${needs}</string></dict></plist>`)
  execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'pipe' })
  return app
}
const versionIn = (app: string) => readFileSync(join(app, 'Contents/Resources/version'), 'utf8')

function dmgWith(version: string, more: Parameters<typeof appIn>[2] = {}, spoil?: (app: string) => void) {
  const dir = folder()
  mkdirSync(join(dir, 'src'))
  const app = appIn(join(dir, 'src'), version, more)
  spoil?.(app)
  execFileSync('xattr', ['-w', 'com.apple.quarantine', '0081;00000000;Chrome;', join(app, 'Contents/Resources/version')])
  const file = join(dir, 'made.dmg')
  execFileSync('hdiutil', ['makehybrid', '-quiet', '-hfs', '-hfs-volume-name', 'KapeCut', '-o', file, join(dir, 'src')], { timeout: 60_000 }) // `create` takes ten seconds
  const data = readFileSync(file)
  const dmg: Dmg = { url: new URL('https://feed.example/KapeCut-9.9.9-universal.dmg'), size: data.length, sha512: createHash('sha512').update(data).digest('base64'), version: '9.9.9' }
  return { dmg, data }
}
async function lay(dmg: Dmg, answer: (stop: AbortSignal) => Response | Promise<Response>, stop = new AbortController()) {
  const [apps, dir] = [folder(), join(folder(), 'update')]
  const bundle = appIn(apps, '1.0.0')
  let asked = 0
  const told: number[] = []
  const go = () => layBeside(dmg, { bundle, dir, system: '15.0', stop: stop.signal, on: (p) => told.push(p), fetch: (async (_url: unknown, init: RequestInit) => (asked++, answer(init.signal!))) as unknown as typeof fetch })
  return { apps, bundle, dir, go, told, asked: () => asked }
}
const mounts = () => execFileSync('mount', { encoding: 'utf8' })

// Side by side: most of the time goes by waiting for a script or for hdiutil.
describe.runIf(process.platform === 'darwin').concurrent('the Mac puts its new version in place', () => {
  test('the download is laid beside the app, checked, with nothing left mounted; a second try does not fetch it again', async () => {
    const { dmg, data } = dmgWith('9.9.9')
    const { go, apps, bundle, dir, told, asked } = await lay(dmg, () => new Response(data))
    const beside = await go()
    expect(versionIn(beside)).toBe('9.9.9')
    expect(versionIn(bundle)).toBe('1.0.0')
    expect(execFileSync('xattr', ['-lr', beside], { encoding: 'utf8' })).not.toContain('com.apple.quarantine')
    expect(told.at(-1)).toBe(100)
    expect(mounts()).not.toContain(dir)
    await go()
    expect(asked()).toBe(1)
    expect(await leftBeside(bundle)).toHaveLength(2)
    expect(readdirSync(apps).filter((n) => !n.startsWith('.'))).toEqual(['KapeCut.app'])
  }, 60_000)

  test('whatever is wrong with the download, the app is not touched and nothing is left beside it', async () => {
    const good = dmgWith('9.9.9')
    const flipped = Buffer.from(good.data)
    flipped[1000] ^= 1
    const other = dmgWith('9.9.8')
    const stranger = dmgWith('9.9.9', { id: 'com.example.other' })
    const newerMac = dmgWith('9.9.9', { needs: '99.0' })
    const changed = dmgWith('9.9.9', {}, (app) => writeFileSync(join(app, 'Contents/Resources/version'), 'changed after it was signed'))
    const cases: [string, Dmg, () => Response | Promise<Response>, RegExp][] = [
      ['one bit', good.dmg, () => new Response(flipped), /not the file it should be/],
      ['cut short', good.dmg, () => new Response(good.data.subarray(0, 5000)), /not the file it should be/],
      ['longer', good.dmg, () => new Response(Buffer.concat([good.data, Buffer.alloc(10)])), /not the file it should be/],
      ['gone', good.dmg, () => new Response('no', { status: 404 }), /could not be found/],
      ['offline', good.dmg, () => Promise.reject(new TypeError('fetch failed')), /connection was lost/],
      ['another version', other.dmg, () => new Response(other.data), /not the KapeCut it should be/],
      ['another app', stranger.dmg, () => new Response(stranger.data), /not the KapeCut it should be/],
      ['a newer macOS', newerMac.dmg, () => new Response(newerMac.data), /needs macOS 99\.0 or later/],
      ['a broken seal', changed.dmg, () => new Response(changed.data), /could not be put beside/],
      ['no room', { ...good.dmg, size: 2 ** 50 }, () => new Response(good.data), /not enough room/],
    ]
    await Promise.all(cases.map(async ([what, dmg, answer, why]) => {
      const { go, bundle, dir } = await lay(dmg, answer)
      await expect(go(), what).rejects.toThrow(why)
      expect(versionIn(bundle), what).toBe('1.0.0')
      expect(await leftBeside(bundle), what).toEqual([])
      expect(mounts(), what).not.toContain(dir)
    }))
  }, 120_000)

  test('stopped halfway it ends, with nothing left', async () => {
    const { dmg, data } = dmgWith('9.9.9')
    const stop = new AbortController()
    const { go, bundle } = await lay(dmg, (signal) => {
      signal.addEventListener('abort', () => body.error(signal.reason)) // as a real fetch does
      let body!: ReadableStreamDefaultController
      return new Response(new ReadableStream({ start: (c) => ((body = c).enqueue(data.subarray(0, 100)), void setTimeout(() => stop.abort(), 50)) }))
    }, stop)
    await expect(go()).rejects.toThrow()
    expect(await leftBeside(bundle)).toEqual([])
  }, 30_000)

  test('where KapeCut cannot be swapped it says why', async () => {
    const bundle = appIn(folder(), '1.0.0')
    expect(bundleOf(join(bundle, 'Contents/MacOS/KapeCut'))).toBe(bundle)
    expect(await cannotSwap(bundle)).toBeUndefined()
    expect(await cannotSwap('/Volumes/KapeCut/KapeCut.app')).toMatch(/not in Applications yet/)
    expect(await cannotSwap('/private/var/folders/x/AppTranslocation/y/d/KapeCut.app')).toMatch(/not in Applications yet/)
    expect(await cannotSwap('/usr/local/node')).toMatch(/installed app/)
    const apps = join(bundle, '..')
    chmodSync(apps, 0o555) // as /Applications is for a user who is no admin
    try {
      expect(await cannotSwap(bundle)).toMatch(/may not change the folder/)
    } finally {
      chmodSync(apps, 0o755)
    }
  })

  // The swap itself, as it runs once KapeCut has closed. opener: stands in for `open`, which would start a real app.
  async function swap(o: { fresh?: Parameters<typeof appIn>[2]; opener?: string; before?: (at: { apps: string; bundle: string; beside: string }) => void; closes?: boolean }) {
    const [apps, other] = [folder(), folder()]
    const bundle = appIn(apps, '1.0.0')
    const beside = join(apps, '.KapeCut-new-test')
    execFileSync('ditto', [appIn(folder(), '9.9.9', o.fresh), beside])
    const [opener, opened, log] = [join(other, 'open'), join(other, 'opened'), join(other, 'log')]
    writeFileSync(opener, o.opener ?? `#!/bin/sh\nprintf '%s\\n' "$(cat "$1/Contents/Resources/version") $*" >> '${opened}'\n"$1/Contents/MacOS/KapeCut" 25 >/dev/null 2>&1 &\n`, { mode: 0o755 })
    const old = spawn(join(bundle, 'Contents/MacOS/KapeCut'), ['60'])
    started.push(old)
    o.before?.({ apps, bundle, beside })
    const script = swapOnceClosed({ bundle, beside, log, args: ['--user-data-dir=/a b'], pid: old.pid!, opener })
    await new Promise((r) => setTimeout(r, 500))
    expect(versionIn(bundle)).toBe('1.0.0') // not while KapeCut is open
    old.kill()
    const code = await new Promise((done) => script.once('close', done))
    return { code, bundle, apps, now: versionIn(bundle), opened: existsSync(opened) ? readFileSync(opened, 'utf8').trim().split('\n') : [], log: readFileSync(log, 'utf8'), left: readdirSync(apps) }
  }

  test('once KapeCut has closed the new one is in its place and opens, with what the old one was started with', async () => {
    const r = await swap({})
    expect(r).toMatchObject({ code: 0, now: '9.9.9', left: ['KapeCut.app'] })
    expect(r.opened).toEqual([`9.9.9 ${r.bundle} --args --user-data-dir=/a b`])
    expect(await openElsewhere(r.bundle)).toBe(true) // it runs; for another process that is "elsewhere"
  }, 60_000)

  test('a new one that does not open is taken away again: the old one is whole and opens', async () => {
    const r = await swap({ fresh: { runs: false } })
    expect(r).toMatchObject({ code: 1, now: '1.0.0', left: ['KapeCut.app'] })
    expect(r.opened.map((l) => l.split(' ')[0])).toEqual(['9.9.9', '1.0.0'])
    execFileSync('codesign', ['--verify', '--strict', r.bundle])
  }, 60_000)

  test('a new one that is gone, or a folder that lets nothing be moved: the old one opens', async () => {
    const gone = await swap({ before: ({ beside }) => execFileSync('rm', ['-rf', beside]) })
    expect(gone).toMatchObject({ code: 1, now: '1.0.0', left: ['KapeCut.app'] })
    expect(gone.opened).toHaveLength(1)
    let shut = ''
    const locked = await swap({ before: ({ apps }) => chmodSync((shut = apps), 0o555) })
    chmodSync(shut, 0o755)
    expect(locked).toMatchObject({ code: 1, now: '1.0.0' })
    expect(locked.opened).toHaveLength(1)
  }, 60_000)

  test('while somebody else has the same KapeCut open it is left as it is', async () => {
    const r = await swap({ before: ({ bundle }) => void started.push(spawn(join(bundle, 'Contents/MacOS/KapeCut'), ['60'])) })
    expect(r).toMatchObject({ code: 1, now: '1.0.0', left: ['KapeCut.app'] })
    expect(r.log).toContain('open elsewhere')
  }, 60_000)

  test('only what KapeCut left itself is cleared away', async () => {
    const apps = folder()
    const bundle = appIn(apps, '1.0.0')
    for (const name of ['.KapeCut-old-1', '.KapeCut-new-1', '.other', 'Notes.app']) mkdirSync(join(apps, name))
    expect((await leftBeside(bundle)).map((p) => p.slice(apps.length + 1)).sort()).toEqual(['.KapeCut-new-1', '.KapeCut-old-1'])
    expect(statSync(bundle).isDirectory()).toBe(true)
  })
})
