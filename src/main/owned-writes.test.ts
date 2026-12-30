import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { open, type FileHandle } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { writeWhole } from './owned-writes'

const film = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)
/** The file as a disk has it that takes at most `most` bytes a time, and `room` in all. */
const slow = (file: FileHandle, most: number, room = Infinity) =>
  ({ write: async (data: Uint8Array, from: number, length: number, at: number) => {
    const { bytesWritten } = await file.write(data, from, Math.min(length, most, room), at)
    room -= bytesWritten
    return { bytesWritten }
  } }) as unknown as FileHandle

test('a piece the disk takes only a part of at a time is written whole, in its place', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-whole-'))
  const file = await open(join(dir, 'encoded.mp4'), 'w')
  await writeWhole(slow(file, 333), film, 0)
  await writeWhole(slow(file, 64), film.subarray(0, 500), 1000)
  await writeWhole(file, film.subarray(0, 10), 20) // the head of an MP4 is written again at the end
  await file.close()
  const wanted = Buffer.concat([film, film.subarray(0, 500)])
  wanted.set(film.subarray(0, 10), 20)
  expect(readFileSync(join(dir, 'encoded.mp4')).equals(wanted)).toBe(true)
  rmSync(dir, { recursive: true })
})

test('a disk that takes no more, or fails, is said in plain words', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  const file = await open(join(mkdtempSync(join(tmpdir(), 'kapecut-whole-')), 'encoded.mp4'), 'w')
  await expect(writeWhole(slow(file, 333, 600), film, 0)).rejects.toThrow('the disk is full. Make some room, then try again')
  await file.close()
  const fails = (code: string) => ({ write: () => Promise.reject(Object.assign(new Error(`${code}: x, write`), { code })) }) as unknown as FileHandle
  await expect(writeWhole(fails('ENOSPC'), film, 0)).rejects.toThrow('the disk is full. Make some room, then try again')
  await expect(writeWhole(fails('EIO'), film, 0)).rejects.toThrow('the video could not be written to the disk. Try again')
  quiet.mockRestore()
})
