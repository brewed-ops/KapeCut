import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test, vi } from 'vitest'
import { LIMITS, plainName, saveFile, stillSvg } from './save'

vi.setConfig({ testTimeout: 30_000 })
let project: string
let spent: number
beforeEach(() => ((project = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-save-')))), (spent = 0)))
const save = (name: unknown, body: Buffer | string | Response, stop: AbortSignal = AbortSignal.timeout(20_000), left = Infinity) =>
  saveFile({ project, work: join(project, '.kapecut/web'), name, from: async () => (body instanceof Response ? body : new Response(new Uint8Array(Buffer.from(body)))), spend: (n) => (spent += n) <= left, stop })
/** A file as ffmpeg makes it. */
const made = (name: string, ...args: string[]) => {
  const path = join(project, `.${name}`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', ...args, path], { timeout: 20_000 })
  return readFileSync(path)
}
const nothing = () => {
  expect(existsSync(join(project, 'from-web'))).toBe(false)
  expect(readdirSync(join(project, '.kapecut/web'))).toEqual([])
}

test('a picture is saved by what it is and not by what it is called, and never over another', async () => {
  const [red, blue] = ['red', 'blue'].map((c) => made(`${c}.png`, `color=${c}:s=40x20`, '-frames:v', '1'))
  expect(await save('logo.jpg', red)).toEqual({ file: 'from-web/logo.png', kind: 'picture', w: 40, h: 20, bytes: red.length })
  expect((await save('logo', red)).file).toBe('from-web/logo.png') // the same once more
  expect((await save('logo', blue)).file).toBe('from-web/logo-2.png')
  expect(readFileSync(join(project, 'from-web/logo.png'))).toEqual(red)
  expect(readdirSync(join(project, '.kapecut/web'))).toEqual([])
})
test('no name leads out of the folder', async () => {
  const names = { '../../x': 'x', '/etc/passwd': 'passwd', '..\\..\\win.ini': 'win', '.htaccess': 'htaccess', 'My logo (1).png': 'My-logo-1', CON: 'file-CON', 'nul.png': 'file-nul', '': 'file', '..': 'file', 'café': 'café' }
  for (const [name, is] of Object.entries(names)) expect(plainName(name), name).toBe(is)
  expect(plainName({ toString: () => '../x' })).toBe('file')
})
test('what is none of what a film takes is not saved, and nothing half stays', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const [body, says] of [['<!doctype html><p>Sign in', 'no picture'], ['PK\x03\x04', 'no picture'], ['', 'empty'], [new Response('x', { status: 404 }), '404'], [new Response('x', { headers: { 'content-length': String(LIMITS.one + 1) } }), 'larger than']] as const) await expect(save('x', body), says).rejects.toThrow(says)
  await expect(save('x', 'x'.repeat(5000), undefined, 1000)).rejects.toThrow('took enough')
  await expect(save('x', new Response(new ReadableStream()), AbortSignal.timeout(100))).rejects.toThrow('too long')
  nothing()
})
test.skipIf(process.platform === 'win32')('a folder that leads elsewhere gets nothing', async () => {
  const out = join(project, '.out')
  mkdirSync(out)
  symlinkSync(out, join(project, 'from-web'))
  await expect(save('x', '<svg width="1" height="1"/>')).rejects.toThrow('leads out')
  expect(readdirSync(out)).toEqual([])
})
test('an SVG that does nothing by itself, with its size on it; any other is refused', async () => {
  expect(await save('mark', '<svg viewBox="0 0 40 20"><path d="M0 0h9"/></svg>')).toMatchObject({ file: 'from-web/mark.svg', kind: 'svg', w: 40, h: 20 })
  expect(readFileSync(join(project, 'from-web/mark.svg'), 'utf8')).toBe('<svg width="40" height="20" viewBox="0 0 40 20"><path d="M0 0h9"/></svg>')
  expect(stillSvg('<svg width="100%" height="100%" viewBox="0 0 4 2"/>')).toMatchObject({ w: 4, h: 2 })
  for (const bad of ['<svg width="1" height="1"><script>x</script></svg>', '<svg width="1" height="1" onload="x"/>', '<svg width="1" height="1"><svg:script/></svg>', '<svg width="1" height="1"><animate/></svg>', '<svg width="1" height="1"><a href="javascript:x"/></svg>', '<svg width="1" height="1"><foreignObject/></svg>', '<!DOCTYPE svg [<!ENTITY a "b">]><svg width="1" height="1"/>', '<svg/>']) expect(stillSvg(bad), bad).toBeNull()
  await expect(save('x', '<svg width="1" height="1"><image href="https://evil.test/x.png"/></svg>')).rejects.toThrow('SVG')
})
test('sounds and videos: those a film plays stay as they are, others are made ready', async () => {
  const wav = made('a.wav', 'sine=duration=0.5')
  expect(await save('beep', wav)).toMatchObject({ file: 'from-web/beep.wav', kind: 'sound', seconds: 0.5 })
  const old = made('b.avi', 'color=red:s=64x32:d=0.4:r=10', '-c:v', 'mpeg4')
  const got = await save('old', old)
  expect(got).toMatchObject({ file: 'from-web/old.mp4', kind: 'video', w: 64, h: 32 })
  const same = await save('same', readFileSync(join(project, got.file)))
  expect(same).toMatchObject({ file: 'from-web/same.mp4', bytes: got.bytes })
})
