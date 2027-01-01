import { readFileSync } from 'node:fs'
import { chmod, rm } from 'node:fs/promises'
import { makerOf, serviceOf, type KeyInfo, type ServiceId } from '../../renderer/connect/services'
import { writeAtomic } from '../owned-writes'

// The user's API key (ADR 0028): on the disk only as the system's own key store sealed it, in app data, and together with the address it is
// for, so that a changed file cannot have it sent elsewhere. It is in no Project, log or command line, and the page never gets it.

export type Service = { service: ServiceId; address: string; model: string; sees: boolean; key: string }
/** The system's key store. ready: false when it would keep a key in plain text or not at all. */
export type Box = { ready: () => Promise<boolean>; seal: (text: string) => Promise<Buffer>; open: (sealed: Buffer) => Promise<string> }

const HERE = ['localhost', '127.0.0.1', '[::1]']
/** Whether what is sent there stays on this computer. */
export const isHere = (address: string) => HERE.includes(new URL(address).hostname)

/** The address as it is used, or null for one that no key may go to: only https, but for this computer. */
export function addressOf(text: unknown): string | null {
  try {
    const url = new URL(String(text).trim())
    if (url.username || url.password || url.search || url.hash) return null
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && HERE.includes(url.hostname))) return null
    return (url.origin + url.pathname).replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  } catch {
    return null
  }
}

const nameOf = (s: Pick<Service, 'service' | 'model'>) => (s.service === 'other' ? s.model : serviceOf(s.service)!.name)

export function keyStore(file: string, box: Box) {
  type Kept = Omit<Service, 'key'> & { sealed?: string }
  let open: Service | undefined // as it was last used, so the system's store is asked once
  let session = false // it could not be sealed: it goes when KapeCut ends
  const read = (): Kept | null => {
    try {
      const { version, service, address, model, sees, sealed } = JSON.parse(readFileSync(file, 'utf8'))
      const fine = version === 1 && serviceOf(service) && addressOf(address) === address && typeof model === 'string' && model && (sealed === undefined || typeof sealed === 'string')
      return fine ? { service, address, model, sees: sees === true, sealed } : null
    } catch {
      return null // none, or broken
    }
  }
  return {
    /** Never asks the system's store, which may ask the user. */
    info: (): KeyInfo | null => {
      const s = open ?? read()
      const maker = s && makerOf(s)
      return s && { service: s.service, name: nameOf(s), address: s.address, model: s.model, sees: s.sees, kept: !session, ...(maker && { maker }) }
    },
    /** With the key, for a run. null: none, or the system does not give it out. */
    get: async (): Promise<Service | null> => {
      if (open) return open
      const kept = read()
      if (!kept) return null
      const { sealed, ...rest } = kept
      if (!sealed) return (open = { ...rest, key: '' })
      try {
        const { address, key } = JSON.parse(await box.open(Buffer.from(sealed, 'base64')))
        return address === rest.address && typeof key === 'string' ? (open = { ...rest, key }) : null
      } catch {
        console.error('[kapecut] The system did not open the API key') // no word of why: it may hold some of it
        return null
      }
    },
    /** Takes the place of the one there was. */
    put: async (s: Service) => {
      const { key, ...rest } = s
      session = !!key && !(await box.ready())
      if (session) await rm(file, { force: true })
      else {
        const sealed = key ? (await box.seal(JSON.stringify({ address: s.address, key }))).toString('base64') : undefined
        await writeAtomic(file, JSON.stringify({ version: 1, ...rest, sealed }))
        if (process.platform !== 'win32') await chmod(file, 0o600)
      }
      open = s
    },
    drop: async () => {
      open = undefined
      session = false
      await rm(file, { force: true })
    },
  }
}
export type KeyStore = ReturnType<typeof keyStore>
