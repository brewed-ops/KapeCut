import { execFile, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, openSync } from 'node:fs'
import { access, constants, lstat, mkdir, readdir, rm, stat, statfs } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { newer } from '../renderer/whats-new/changelog'

// The Mac puts its new version in place by itself (ADR 0006). The app is not signed by Apple, so macOS' own updater does not take it. KapeCut gets the dmg of the
// Release, holds it against the size and SHA-512 of the feed, lays the new app beside the old one, and once KapeCut has closed a small script swaps the two.

export type Dmg = { url: URL; size: number; sha512: string; version: string }

/** An error whose message is for the user. */
class Told extends Error {}
const run = promisify(execFile)
const NEW = '.KapeCut-new-'
const OLD = '.KapeCut-old-'
const QUIET = 30_000 // ms without a byte: the connection is gone
const APP_ID = 'com.brewedops.kapecut'

/** The .app a program runs from, by the path of the program. */
export const bundleOf = (exe: string) => dirname(dirname(dirname(exe)))

/** Why KapeCut cannot be swapped where it is, as a sentence; undefined when it can. */
export async function cannotSwap(bundle: string): Promise<string | undefined> {
  if (!bundle.endsWith('.app')) return 'KapeCut does not run as an installed app.'
  // Opened in the disk image, or in the hidden copy macOS makes of a quarantined app: neither is where KapeCut lives.
  if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) return 'KapeCut was opened from its download and is not in Applications yet.'
  // Its own folder too: an app another user put there can be moved aside, but never cleared away.
  const mayWrite = (path: string) => access(path, constants.W_OK).then(() => true, () => false)
  if (!(await mayWrite(dirname(bundle))) || !(await mayWrite(bundle))) return 'Your account on this Mac may not change the folder KapeCut is in.'
}

/** Whether another KapeCut runs from this .app: one of another user of this Mac, who has it open too. */
export async function openElsewhere(bundle: string, own = process.pid) {
  const { stdout } = await run('/bin/ps', ['-axww', '-o', 'pid=,comm='], { maxBuffer: 2 ** 24 })
  return stdout.split('\n').some((line) => {
    const [, pid, program] = /^\s*(\d+) (.*)$/.exec(line) ?? []
    return !!program?.startsWith(`${bundle}/Contents/MacOS/`) && Number(pid) !== own
  })
}

const sha512 = async (file: string) => {
  const hash = createHash('sha512')
  for await (const data of createReadStream(file, { highWaterMark: 2 ** 20 })) hash.update(data as Buffer)
  return hash.digest('base64')
}

/** Gets the dmg to `file`, unless it is there already. on: 0 to 100. */
async function load(dmg: Dmg, file: string, get: typeof fetch, stop: AbortSignal, on: (percent: number) => void) {
  if ((await lstat(file).catch(() => null))?.size === dmg.size && (await sha512(file)) === dmg.sha512) return
  const silent = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const heard = () => (clearTimeout(timer), (timer = setTimeout(() => silent.abort(), QUIET)))
  const signal = AbortSignal.any([stop, silent.signal])
  const hash = createHash('sha512')
  let got = 0
  heard()
  try {
    const res = await get(dmg.url, { signal })
    if (!res.ok || !res.body) throw new Told('The new version could not be found. Try again later.')
    await pipeline(
      res.body as unknown as AsyncIterable<Uint8Array>,
      async function* (from: AsyncIterable<Uint8Array>) {
        for await (const data of from) {
          heard()
          if ((got += data.length) > dmg.size) break
          hash.update(data)
          on(Math.floor((got / dmg.size) * 100))
          yield data
        }
      },
      createWriteStream(file),
      { signal },
    )
  } catch (e) {
    if (e instanceof Told || stop.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
    console.error('[kapecut] the update could not be downloaded:', e)
    throw new Told('The connection was lost. Check your internet, then try again.')
  } finally {
    clearTimeout(timer)
  }
  if (got !== dmg.size || hash.digest('base64') !== dmg.sha512) throw new Told('What was downloaded is not the file it should be, so KapeCut threw it away.')
}

/** Throws unless the .app is KapeCut, whole, of that version, and opens on this macOS. */
async function checkApp(app: string, version: string, system: string) {
  const read = async (key: string) => (await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', join(app, 'Contents/Info.plist')])).stdout.trim()
  if ((await read('CFBundleIdentifier')) !== APP_ID || (await read('CFBundleShortVersionString')) !== version) throw new Told('What was downloaded is not the KapeCut it should be.')
  const needs = await read('LSMinimumSystemVersion').catch(() => '0')
  const three = (v: string) => [...v.split('.'), '0', '0'].slice(0, 3).join('.')
  if (newer(three(needs), three(system))) throw new Told(`KapeCut ${version} needs macOS ${needs} or later. This Mac has ${system}.`)
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
}

/**
 * Gets the new version and lays it beside the .app, checked. dir: for the download, KapeCut's own. Resolves to where it is. Whatever fails, the .app was not touched.
 */
export async function layBeside(dmg: Dmg, o: { bundle: string; dir: string; system: string; fetch: typeof fetch; stop: AbortSignal; on: (percent: number) => void }): Promise<string> {
  const [file, mount] = [join(o.dir, 'KapeCut.dmg'), join(o.dir, 'mount')]
  const beside = join(dirname(o.bundle), NEW + randomBytes(6).toString('hex'))
  const signal = o.stop
  let mounted = false
  try {
    await mkdir(mount, { recursive: true })
    for (const path of new Set([o.dir, dirname(o.bundle)])) {
      const { bavail, bsize } = await statfs(path)
      if (bavail * bsize < dmg.size * 4) throw new Told('There is not enough room on the disk. Make some, then try again.')
    }
    await load(dmg, file, o.fetch, o.stop, o.on)
    o.on(100)
    mounted = true // also when attach is stopped halfway
    await run('/usr/bin/hdiutil', ['attach', '-quiet', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, file], { signal })
    // Without what macOS notes about files, so without a quarantine mark too, as scripts/install-mac.sh: it was held against its hash, and macOS does not ask again.
    await run('/usr/bin/ditto', ['--norsrc', '--noextattr', '--noqtn', '--noacl', join(mount, 'KapeCut.app'), beside], { signal })
    await checkApp(beside, dmg.version, o.system)
    return beside
  } catch (e) {
    await rm(beside, { recursive: true, force: true }).catch(() => {})
    if (e instanceof Told || o.stop.aborted) throw e
    console.error('[kapecut] the update could not be laid beside KapeCut:', e)
    const full = (e as NodeJS.ErrnoException).code === 'ENOSPC' || /no space left/i.test(String((e as { stderr?: string }).stderr))
    throw new Told(full ? 'There is not enough room on the disk. Make some, then try again.' : 'The new version could not be put beside this one.')
  } finally {
    if (mounted) await run('/usr/bin/hdiutil', ['detach', '-quiet', '-force', mount]).catch(() => {})
  }
}

/**
 * Runs once KapeCut has closed, on its own. $1 the process to wait for, $2 the .app, $3 the new one beside it, $4 where the old one waits, $5 what opens an app,
 * then what KapeCut was started with. The two are renamed in one folder, so nothing is copied and nothing can be half done. The old one is only removed when the
 * new one runs; until then every way out puts it back and opens it.
 */
export const SWAP = `
trap '' HUP INT TERM
pid=$1 app=$2 new=$3 old=$4 opener=$5
shift 5
running() { /bin/ps -axww -o comm= | /usr/bin/awk -v at="$app/Contents/$1" 'index($0, at) == 1 { found = 1 } END { exit !found }'; }
start() {
  hide=
  [ "\${KAPECUT_HIDDEN:-}" != 1 ] || hide='-g -j --env KAPECUT_HIDDEN=1'
  for _ in 1 2 3; do
    if [ $# -gt 0 ]; then "$opener" $hide "$app" --args "$@"; else "$opener" $hide "$app"; fi && return 0
    /bin/sleep 1
  done
  return 1
}
n=0
while /bin/kill -0 "$pid" 2>/dev/null; do
  n=$((n + 1))
  [ $n -lt 300 ] || { echo 'KapeCut did not close'; /bin/rm -rf "$new"; exit 1; }
  /bin/sleep 0.2
done
n=0
while running '' && [ $n -lt 50 ]; do n=$((n + 1)); /bin/sleep 0.2; done
if running ''; then echo 'KapeCut is open elsewhere'; /bin/rm -rf "$new"; start "$@"; exit 1; fi
if ! /bin/mv "$app" "$old"; then echo 'the old one cannot be moved'; /bin/rm -rf "$new"; start "$@"; exit 1; fi
if ! /bin/mv "$new" "$app"; then echo 'the new one cannot be moved'; /bin/mv "$old" "$app"; /bin/rm -rf "$new"; start "$@"; exit 1; fi
if start "$@"; then
  n=0
  while ! running MacOS/ && [ $n -lt 100 ]; do n=$((n + 1)); /bin/sleep 0.2; done
  /bin/sleep 3
  if running MacOS/; then echo 'done'; /bin/rm -rf "$old"; exit 0; fi
fi
echo 'the new one does not open'
/bin/mv "$app" "$new" && /bin/mv "$old" "$app"
/bin/rm -rf "$new"
start "$@"
exit 1
`

/** Leaves the swap to the script, which waits for KapeCut to close. args: what to start the new one with. */
export function swapOnceClosed(o: { bundle: string; beside: string; log: string; args: string[]; pid?: number; opener?: string }) {
  const old = join(dirname(o.bundle), OLD + randomBytes(6).toString('hex'))
  const out = openSync(o.log, 'w')
  return spawn('/bin/sh', ['-c', SWAP, 'kapecut-update', String(o.pid ?? process.pid), o.bundle, o.beside, old, o.opener ?? '/usr/bin/open', ...o.args], { detached: true, stdio: ['ignore', out, out], cwd: '/' })
}

/** What an update that was cut off left beside the .app. Listed now, removed by the caller later: a swap may still be ending. */
export async function leftBeside(bundle: string) {
  const own = process.getuid?.()
  const found: string[] = []
  for (const name of await readdir(dirname(bundle)).catch(() => [])) {
    const path = join(dirname(bundle), name)
    if ((name.startsWith(NEW) || name.startsWith(OLD)) && basename(bundle) !== name && (await stat(path).catch(() => null))?.uid === own) found.push(path)
  }
  return found
}
