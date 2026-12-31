import { lookup as ask, type LookupAddress } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'

// Which addresses the AI may have KapeCut open (ADR 0037): public ones, on http and https. Nothing of this computer, the network it is in or a cloud's own services.

const shut = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) shut.addSubnet(net, bits, 'ipv4')
shut.addAddress('168.63.129.16') // Azure's own service, on a public number
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) shut.addSubnet(net, bits, 'ipv6') // tunnels that hold another address, and examples
const given = new BlockList() // what is given out to the public at all
given.addSubnet('2000::', 3, 'ipv6')
const carries = new BlockList() // an IPv4 address in IPv6 clothes, as networks without IPv4 have them
carries.addSubnet('64:ff9b::', 96, 'ipv6')
carries.addSubnet('::ffff:0:0', 96, 'ipv6')

/** Whether a number is an address anybody on the internet has. */
export function isPublic(ip: string): boolean {
  const kind = isIP(ip)
  if (kind === 4) return !shut.check(ip, 'ipv4')
  if (kind !== 6 || ip.includes('%')) return false
  if (carries.check(ip, 'ipv6')) {
    const [high, low] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split(':').slice(-2).map((part) => parseInt(part || '0', 16))
    return isPublic([high >> 8, high & 255, low >> 8, low & 255].join('.'))
  }
  return given.check(ip, 'ipv6') && !shut.check(ip, 'ipv6')
}

export class Closed extends Error {
  code = 'ECLOSED'
  constructor(host: string) {
    super(`${host} is not on the public internet`)
  }
}

/** For net.connect: the numbers of a name, all of them public. What is connected to is what was looked at, so a name that changes in between gets nowhere. */
export const publicLookup: LookupFunction = (host, options, done) =>
  ask(host, { ...options, all: true }, (e, all: LookupAddress[]) => {
    const no = e ?? (all.length && all.every((a) => isPublic(a.address)) ? null : new Closed(host))
    if (no) return done(no as NodeJS.ErrnoException, '', 0)
    if (options.all) return (done as unknown as (e: null, all: LookupAddress[]) => void)(null, all)
    done(null, all[0].address, all[0].family)
  })

/** The address as a URL, null for what is no web page: another protocol, or a name and password in it. */
export function webAddress(text: unknown): URL | null {
  if (typeof text !== 'string' || text.length > 4000 || !URL.canParse(text)) return null
  const url = new URL(text)
  return /^https?:$/.test(url.protocol) && url.hostname && !url.username && !url.password ? url : null
}

/** The same address however it is written: with or without www, a last slash or a place in the page. */
export function sameAddress(url: URL): string {
  return `${url.hostname.replace(/^www\./, '').replace(/\.$/, '')}${url.port && `:${url.port}`}${url.pathname.replace(/\/+$/, '')}${url.search}`
}

/** The addresses a person wrote in a text, also without https://. */
export const addressesIn = (text: string): URL[] =>
  [...text.matchAll(/(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+[\p{L}][\p{L}\p{N}-]+(?::\d+)?(?:[/?][^\s<>"'`]*)?/giu)].flatMap(([found]) => {
    const plain = found.replace(/[.,;:!?)\]}*]+$/, '')
    return webAddress(/^https?:/i.test(plain) ? plain : `https://${plain}`) ?? []
  })
