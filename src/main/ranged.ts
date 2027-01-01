import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'

/**
 * The part of a file a request asks for (`Range: bytes=from-to`), so the page reads a long Video file piece by piece and never
 * holds all of it. null: it asks for no part, or the file cannot be read, and the usual answer goes out.
 */
export async function ranged(file: string, range: string | null): Promise<Response | null> {
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(range ?? '') ?? []
  if (from === undefined) return null
  const found = await stat(file).catch(() => null)
  if (!found?.isFile()) return null
  const [start, end] = [Number(from), Math.min(to ? Number(to) : Infinity, found.size - 1)]
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${found.size}` } })
  const body = Readable.toWeb(createReadStream(file, { start, end, highWaterMark: 2 ** 18 })) as ReadableStream
  return new Response(body, { status: 206, headers: { 'content-range': `bytes ${start}-${end}/${found.size}`, 'content-length': String(end - start + 1), 'accept-ranges': 'bytes', 'cache-control': 'no-store' } })
}

/** What a request gets that only asks whether a file is there, as the page of each clip does: without the file, which nobody would read and which stayed in memory. null: it cannot be read. */
export async function headOf(file: string): Promise<Response | null> {
  const found = await stat(file).catch(() => null)
  return found?.isFile() ? new Response(null, { headers: { 'content-length': String(found.size), 'accept-ranges': 'bytes', 'cache-control': 'no-store' } }) : null
}
