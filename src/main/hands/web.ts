import type { PageRead } from './read-page'

/** What a page is once KapeCut opened it. address: where it ended up. pictures: JPEGs of it as a person sees it, y px from its top. */
export type Opened = { address: string; status: number; page: PageRead; pictures: { y: number; jpeg: Uint8Array }[] }
/** For the AI: why a page could not be opened. */
export class NotOpened extends Error {}

/** The web, as the AI of one Run has it: pages in a window nobody sees (web-window.ts), and files. */
export type Web = {
  open(address: string, stop: AbortSignal): Promise<Opened>
  fetch(address: string, init: RequestInit): Promise<Response>
  /** Whether that name turned out to be no public one. */
  closed(host: string): boolean
  close(): Promise<void>
}
