import { promisify } from 'node:util'
import { crc32, deflateRaw, inflateRaw } from 'node:zlib'
import { fileKind } from '../renderer/files/kind'
import { plainLine } from '../renderer/style/template'
import { MAX_FILES } from './templates'

// The file of a Pack (ADR 0029): a plain zip, of which only what KapeCut itself writes is taken. Both ways are in memory, so nothing of a file that is
// refused ever touches the disk. Node has the packing and the checksum; the rest is a few numbers, so no library is needed.

const MB = 2 ** 20
/** bytes: of the file itself. one, all: unpacked. ratio: how much smaller a file may have become; real ones stay far under it, a zip bomb does not. */
export const LIMITS = { bytes: 150 * MB, one: 100 * MB, all: 200 * MB, ratio: 100 }
const [LOCAL, CENTRAL, END] = [0x04034b50, 0x02014b50, 0x06054b50]
const [pack, unpack] = [promisify(deflateRaw), promisify(inflateRaw)]

/** A file name as it may be shown. */
export const shown = (path: string) => plainLine(path, 60) || 'a file without a name'

/** Whether a Template has any use for this kind of file. */
export const isItsKind = (path: string) => fileKind(path) !== 'other' || /\.(html?|css|m?js|json|md|txt)$/i.test(path)

// Names Windows keeps for itself, with any ending.
const DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i
/** Whether a path is one plain file or folder inside its own folder on every system: nothing that leads out, is hidden, or is another name on disk. */
export const isPlainPath = (path: string) =>
  path.length <= 180 &&
  path.split('/').length <= 10 &&
  path.split('/').every(
    (part) =>
      !!part &&
      part.length <= 120 &&
      !/^[. ]|[. ]$/.test(part) && // .., hidden, and what Windows cuts off
      !/[\\:*?"<>|\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(part) &&
      !DEVICE.test(part.split('.')[0].trim()),
  )

/** One zip of these files, by their '/'-separated path. It has no dates, no owner and no notes: nothing about who made it. */
export async function writeZip(files: ReadonlyMap<string, Buffer>): Promise<Buffer> {
  const [parts, list]: [Buffer[], Buffer[]] = [[], []]
  let at = 0
  for (const [path, data] of files) {
    const name = Buffer.from(path, 'utf8')
    const small = await pack(data)
    const packed = small.length < data.length
    const body = packed ? small : data
    const head = Buffer.alloc(26) // the part both records share, from "version needed" on
    head.writeUInt16LE(20, 0)
    head.writeUInt16LE(0x800, 2) // the name is UTF-8
    head.writeUInt16LE(packed ? 8 : 0, 4)
    head.writeUInt16LE(0x21, 8) // 1 January 1980, the first day a zip knows
    head.writeUInt32LE(crc32(data), 10)
    head.writeUInt32LE(body.length, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(name.length, 22)
    const local = Buffer.alloc(4)
    local.writeUInt32LE(LOCAL)
    const central = Buffer.alloc(6)
    central.writeUInt32LE(CENTRAL)
    central.writeUInt16LE(20, 4)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    parts.push(local, head, name, body)
    list.push(central, head, tail, name)
    at += 30 + name.length + body.length
  }
  const size = list.reduce((sum, b) => sum + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(END)
  end.writeUInt16LE(files.size, 8)
  end.writeUInt16LE(files.size, 10)
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, ...list, end])
}

/**
 * Every file in the zip, checked. Throws in words for the user at the first thing that is not right: all names, kinds and sizes are looked at before
 * anything is unpacked, and nothing unpacks to more than it said it would. out: names to pass over, for a zip somebody else's program made (ADR 0038).
 */
export async function readZip(zip: Buffer, { called = 'pack', out }: { called?: 'pack' | 'skill'; out?: (path: string) => boolean } = {}): Promise<Map<string, Buffer>> {
  const damaged = (): never => {
    throw new Error(`This file is not a ${called === 'pack' ? 'KapeCut pack' : 'zip KapeCut can open'}, or it is damaged. Get it again, whole, from who sent it`)
  }
  if (zip.length > LIMITS.bytes) throw new Error(`This ${called} is over ${LIMITS.bytes / MB} MB, which is more than KapeCut takes`)
  const end = zip.length - 22 // no note after it: then the end is where it says, and nowhere else
  if (end < 0 || zip.readUInt32LE(end) !== END || zip.readUInt32LE(0) !== LOCAL) damaged()
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  const listed = at
  if (at + zip.readUInt32LE(end + 12) !== end || zip.readUInt32LE(end + 4) !== 0 || zip.readUInt16LE(end + 8) !== count) damaged()
  if (count > MAX_FILES) throw new Error(`This ${called} holds over ${MAX_FILES} files, which is more than KapeCut takes`)

  const found: { path: string; method: number; crc: number; from: number; packed: number; size: number }[] = []
  const names = new Map<string, 'file' | 'folder'>() // as a Mac and Windows tell them apart
  let [all, allPacked] = [0, 0]
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || zip.readUInt32LE(at) !== CENTRAL) damaged()
    const [flags, method, crc, packed, size] = [zip.readUInt16LE(at + 8), zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 16), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24)]
    const [nameLength, type, local] = [zip.readUInt16LE(at + 28), (zip.readUInt32LE(at + 38) >>> 28) & 15, zip.readUInt32LE(at + 42)]
    const rawName = zip.subarray(at + 46, at + 46 + nameLength)
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
    if (at > end) damaged()
    let name = ''
    try {
      name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawName)
    } catch {
      damaged()
    }
    const folder = name.endsWith('/')
    const path = folder ? name.slice(0, -1) : name
    if (out?.(name)) continue
    if (!isPlainPath(path)) throw new Error(`This ${called} holds a file with a name KapeCut does not take: ${shown(name)}`)
    if (type !== 0 && type !== (folder ? 4 : 8)) throw new Error(`This ${called} holds a link to another place, which KapeCut does not take: ${shown(name)}`)
    if (flags & 0x2041) throw new Error(`This ${called} is locked with a password, which KapeCut does not take`)
    if (folder) {
      if (size) damaged()
      continue
    }
    if (!out && !isItsKind(path)) throw new Error(`This ${called} holds a kind of file that a Template has no use for: ${shown(name)}`)
    const same = path.normalize('NFC').toLowerCase()
    const above = same.split('/').slice(0, -1).map((_, n, parts) => parts.slice(0, n + 1).join('/'))
    if (names.has(same) || above.some((f) => names.get(f) === 'file')) throw new Error(`This ${called} holds two files of one name: ${shown(name)}`)
    for (const f of above) names.set(f, 'folder')
    names.set(same, 'file')
    if (method !== 0 && method !== 8) damaged()
    all += size
    allPacked += packed
    if (size > LIMITS.one || all > LIMITS.all || (size > MB && size > packed * LIMITS.ratio)) throw new Error(`This ${called} unpacks to far more than a ${called === 'pack' ? 'Template' : 'skill'} needs, so KapeCut did not open it`)

    // The record right before the file has to name the same one, or two programs would unpack two different things.
    if (local + 30 > listed || zip.readUInt32LE(local) !== LOCAL) damaged()
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    if (from + packed > listed || !zip.subarray(local + 30, local + 30 + zip.readUInt16LE(local + 26)).equals(rawName)) damaged()
    found.push({ path, method, crc, from, packed, size })
  }
  if (at !== end || allPacked > listed) damaged() // the second: files that lie over each other

  const files = new Map<string, Buffer>()
  for (const f of found) {
    const body = zip.subarray(f.from, f.from + f.packed)
    const data = f.method === 0 ? body : await unpack(body, { maxOutputLength: Math.max(1, f.size) }).catch(damaged)
    if (data.length !== f.size || crc32(data) !== f.crc) damaged()
    files.set(f.path, data)
  }
  return files
}
