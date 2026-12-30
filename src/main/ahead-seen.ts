import { holds, NONE, stampOf, sumOf, type Needs } from './ahead-kept'

// What the hidden window that draws the film ahead was given (ADR 0025): each file of the Project a page in it asked for, and what that held. So a picture is
// kept under what it was really drawn from, and not under what is on disk a moment later.
// Each page there opens under an address of its own, /page-<n>/project/..., which all it loads by a relative one has too: its scripts, their modules, a style, the
// fonts of that, a worker, a clip. So each request says whose it is. One that does not (an address from the root) counts for every page that is open.

type Was = { n: number; page?: string; file: string; sum?: string; path?: string; stamp?: string } // sum: of the bytes it got. stamp: it got a part of them, so the file is read for the rest.
const OF_PAGE = /^\/page-(\d+)(?=\/)/

/** One for each window. serve: as for any page. fileOf: where a file of the Project is served from. */
export function aheadSeen(serve: (req: Request) => Promise<Response>, fileOf: (file: string) => string | null) {
  const seen: Was[] = []
  const whole = new Map<string, Promise<string>>() // of a file it got parts of, by its stamp
  const note = (was: Omit<Was, 'n'>) => void seen.push({ n: seen.length, ...was })
  return {
    /** Written down before the page gets it. */
    async serve(asked: Request): Promise<Response> {
      const url = new URL(asked.url)
      const page = OF_PAGE.exec(url.pathname)?.[1]
      if (page) url.pathname = url.pathname.replace(OF_PAGE, '')
      const req = page ? new Request(url, { method: asked.method, headers: asked.headers }) : asked
      if (!url.pathname.startsWith('/project/')) return serve(req) // KapeCut's own files: they are in what goes for all pictures
      let file = url.pathname.slice('/project/'.length)
      try {
        file = decodeURIComponent(file)
      } catch {} // no file has that name
      const path = fileOf(file) ?? undefined
      const stamp = path ? await stampOf(path).catch(() => undefined) : NONE
      const res = await serve(req)
      if (res.status === 404) note({ page, file, sum: NONE })
      else if (res.status === 200 && req.method === 'GET' && !req.headers.has('range') && !url.searchParams.has('from')) {
        const bytes = new Uint8Array(await res.arrayBuffer())
        note({ page, file, sum: sumOf(bytes) })
        return new Response(bytes, { status: res.status, statusText: res.statusText, headers: res.headers })
      } else note({ page, file, path, stamp })
      return res
    },
    /** All a page was given until now. Throws when nobody can tell what a file of it held. */
    async needs(page: number): Promise<Needs> {
      const first = seen.findIndex((w) => w.page === String(page))
      if (first < 0) throw new Error('Not a page of this window')
      const sums: Needs = new Map()
      const parts = new Map<string, Promise<string | undefined>>() // a clip is asked for in very many
      const sumOfParts = async (path: string, stamp: string) => {
        if ((await stampOf(path)) !== stamp) return
        if (!whole.has(stamp)) whole.set(stamp, holds(path))
        return whole.get(stamp)
      }
      for (const { file, sum, path, stamp } of seen.filter((w) => w.n >= first && (w.page === undefined || w.page === String(page)))) {
        const saved = () => new Error(`${file} was saved meanwhile`)
        if (!sum && (!path || !stamp)) throw saved()
        const now = sum ?? (await (parts.get(stamp!) ?? parts.set(stamp!, sumOfParts(path!, stamp!)).get(stamp!)!))
        if (now === undefined) throw saved()
        if (sums.has(file) && sums.get(file) !== now) throw saved()
        sums.set(file, now)
      }
      return sums
    },
  }
}
