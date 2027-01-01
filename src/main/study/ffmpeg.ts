import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { constants, setPriority } from 'node:os'

// Running ffmpeg and ffprobe, and which reader to give them. Imports nothing of the app's own, as study/ runs in Node as it is.

/**
 * What a file is by its first bytes, whatever it is called: the one ffmpeg reader it is given to. Never left to ffmpeg to
 * guess: a text file that is really a playlist would have it open other files. null: nothing KapeCut takes.
 */
export function readerOf(head: Buffer): { reader: string; picture: boolean } | 'heic' | null {
  const text = head.toString('latin1')
  const is = (reader: string, picture = false) => ({ reader, picture })
  if (text.startsWith('\xff\xd8\xff')) return is('jpeg_pipe', true)
  if (text.startsWith('\x89PNG')) return is('png_pipe', true)
  if (text.startsWith('BM')) return is('bmp_pipe', true)
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return is('webp_pipe', true)
  if (text.startsWith('RIFF') && text.slice(8, 11) === 'AVI') return is('avi')
  if (text.startsWith('GIF8')) return is('gif')
  if (head.length > 4 && head.readUInt32BE(0) === 0x1a45dfa3) return is('matroska')
  if (text.slice(4, 8) === 'ftyp') {
    const brand = text.slice(8, 12)
    if (/^avi[fs]$/.test(brand)) return is('mov', true)
    return /^(hei|hev[cmsx]|mif1|msf1)/.test(brand) ? 'heic' : is('mov') // hev1 is a video
  }
  // An older QuickTime file, and a piece of a video as sites send it.
  if (/^(moov|mdat|wide|free|skip|styp|sidx|moof|emsg|prft)$/.test(text.slice(4, 8))) return is('mov')
  if (head.length > 376 && [0, 188, 376].every((at) => head[at] === 0x47)) return is('mpegts')
  return null
}

/**
 * Ends a program at once, with what it started. On Windows the ffmpeg on PATH is often a small launcher (Chocolatey, Scoop):
 * ending that alone leaves the real one at work, holding our pipes and the file.
 */
function end(p: ChildProcess) {
  if (process.platform !== 'win32') return void p.kill('SIGKILL')
  execFile('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }, (e) => e && p.kill('SIGKILL'))
}

/** Runs ffmpeg or ffprobe to its end. each: its output as it comes. behind: the rest of the computer goes first. Rejects with its last words, or once stop says so, after it is gone. */
export function run(tool: string, args: string[], o: { stop: AbortSignal; cwd?: string; each?: (data: Buffer) => void; behind?: boolean }) {
  return new Promise<void>((done, fail) => {
    if (o.stop.aborted) return fail(new Error('stopped'))
    const p = spawn(tool, args, { cwd: o.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const stop = () => end(p)
    if (o.behind && p.pid !== undefined)
      try {
        setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL)
      } catch {} // it has ended already
    if (p.pid !== undefined) o.stop.addEventListener('abort', stop, { once: true })
    let said = ''
    p.stdout.on('data', (d: Buffer) => o.each?.(d))
    p.stderr.on('data', (d: Buffer) => (said = (said + d).slice(-2000)))
    p.on('error', (e) => p.pid === undefined && fail(new Error(`Could not run ${tool}: ${e.message}`)))
    p.on('close', (code, signal) => {
      o.stop.removeEventListener('abort', stop)
      if (o.stop.aborted) fail(new Error('stopped'))
      else if (code === 0) done()
      else fail(new Error(said.trim().split('\n').pop() || `${tool} failed (${signal ?? code})`))
    })
  })
}
