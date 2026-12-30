import { describe, expect, it } from 'vitest'
import { createOwnFile } from './own-file'

function file() {
  let again = 0
  const own = createOwnFile(() => again++)
  /** A job that ends when it is told how. */
  const held = <T>() => {
    let [end, fail] = [(_: T) => {}, (_: Error) => {}]
    const done = new Promise<T>((r, no) => ([end, fail] = [r, no]))
    return { job: () => done, end, fail }
  }
  return { own, held, again: () => again }
}

describe('a file KapeCut writes while it reads it', () => {
  it('what is read with no write about counts', async () => {
    const { own, again } = file()
    expect(await own.read(async () => 'a')).toEqual({ got: 'a', old: false })
    await own.write(async () => false)
    expect(await own.read(async () => 'b')).toEqual({ got: 'b', old: false })
    expect(again()).toBe(0)
  })

  it('an edit made during a read makes it old, also when it is written before the read ends', async () => {
    const { own, held, again } = file()
    const disk = held<string>()
    const read = own.read(disk.job)
    await own.write(async () => false)
    expect(again()).toBe(0)
    disk.end('a')
    expect(await read).toEqual({ got: 'a', old: true })
    expect(again()).toBe(1)
  })

  it('a read that began during a write is old, and the file is read again only after the last one', async () => {
    const { own, held, again } = file()
    const [one, two] = [held<boolean>(), held<boolean>()]
    const writes = [own.write(one.job), own.write(two.job)]
    expect((await own.read(async () => 'a')).old).toBe(true)
    one.end(false)
    await writes[0]
    expect(again()).toBe(0)
    two.end(false)
    await writes[1]
    expect(again()).toBe(1)
  })

  it('it is read again after a write that found something else in it, or failed, which its caller hears', async () => {
    const { own, again } = file()
    await own.write(async () => true)
    expect(again()).toBe(1)
    await expect(own.write(() => Promise.reject(new Error('no')))).rejects.toThrow('no')
    expect(again()).toBe(2)
    expect((await own.read(async () => 'a')).old).toBe(false)
  })
})
