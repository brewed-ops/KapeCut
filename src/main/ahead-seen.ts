import { holds, NONE, stampOf, sumOf, type Needs } from './ahead-kept'

// What the hidden window that draws the film ahead was given (ADR 0025): each file of the Project any page in it asked for, and what that held. So a picture is
// kept under what it was really drawn from, and not under what is on disk a moment later.

type Was = { n: number; sum?: string; path?: string; stamp?: string } // sum: of the bytes it got. stamp: it got a part of them, so the file is read for the rest.
const PROJECT = '/project/'
const decoded = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
/** The path in the Project a URL of the app names. undefined: it names none. */
export const projectPath = (url: string) => {
  const { protocol, pathname } = new URL(url)
  return protocol === 'kapecut:' && pathname.startsWith(PROJECT) ? decoded(pathname.slice(PROJECT.length)) : undefined
}

/** One for each window. serve: as for any page. fileOf: where a file of the Project is served from. */
export function aheadSeen(serve: (req: Request) => Promise<Response>, fileOf: (file: string) => string | null) {
  const seen = new Map<string, Was[]>()
  let n = 0
  const note = (file: string, was: Omit<Was, 'n'>) => {
    const all = seen.get(file) ?? []
    all.push({ n: ++n, ...was })
    seen.set(file, all)
  }
  return {
    /** Written down before the page gets it. */
    async serve(req: Request): Promise<Response> {
      const file = projectPath(req.url)
      if (file === undefined) return serve(req) // KapeCut's own files: they are in what goes for all pictures
      const path = fileOf(file)
      const stamp = path ? await stampOf(path).catch(() => undefined) : NONE
      const res = await serve(req)
      if (res.status === 404) note(file, { sum: NONE })
      else if (res.status === 200 && req.method === 'GET' && !req.headers.has('range') && !new URL(req.url).searchParams.has('from')) {
        const bytes = new Uint8Array(await res.arrayBuffer())
        note(file, { sum: sumOf(bytes) })
        return new Response(bytes, { status: res.status, statusText: res.statusText, headers: res.headers })
      } else note(file, { path: path ?? undefined, stamp })
      return res
    },
    /** Now: what is asked for after it comes later. */
    mark: () => n,
    /**
     * All a Scene was drawn from: itself, what its page says it loaded, and all that was asked for while it drew, whoever did (a worker or a clip of it says nothing).
     * from: when its page began to open. since: when it began to draw this. Whoever waits for it is told what was so now.
     */
    needs(scene: string, loaded: string[], from: number, since: number): () => Promise<Needs> {
      const files = new Set([scene, ...loaded, ...[...seen].filter(([, all]) => all.at(-1)!.n > since).map(([file]) => file)])
      const all = [...files].map((file) => {
        const was = seen.get(file) ?? []
        const own = was.filter((w) => w.n > from)
        return [file, own.length ? own : [...was]] as const // else it came from what the browser keeps
      })
      return async () => {
        const needs: Needs = new Map()
        for (const [file, was] of all) {
          const sums = new Set<string>()
          for (const { sum, path, stamp } of was) {
            if (sum) sums.add(sum)
            else if (!path || !stamp || (await stampOf(path)) !== stamp) throw new Error(`${file} was saved meanwhile`)
            else sums.add(await holds(path))
          }
          if (sums.size !== 1) throw new Error(`Nobody can tell what ${file} held`)
          needs.set(file, [...sums][0])
        }
        return needs
      }
    },
  }
}
