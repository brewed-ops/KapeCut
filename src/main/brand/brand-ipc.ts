import { net, shell } from 'electron'
import { pathToFileURL } from 'node:url'
import { handle } from '../app-sender'
import { newFilmBrand } from './new-film'
import { brandStore } from './store'

// Opened by itself, a logo is a picture and nothing else: nothing in it runs, asks for anything or belongs to KapeCut's page.
const SEALED = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox"

/** What the page may do with Brands (ADR 0041), and the store, for who gives one to a film. project: the open film. serve: answers /brands/<id>/<file>, null for any other path. */
export function handleBrands(root: string, project: () => Promise<string>) {
  const store = brandStore(root, (dir) => shell.trashItem(dir))
  handle('brands:list', store.list)
  handle('brands:make', store.make)
  handle('brands:copy', (_e, id: unknown) => store.copy(id))
  handle('brands:change', (_e, id: unknown, to: unknown) => store.change(id, to))
  handle('brands:logo', (_e, id: unknown, ground: unknown, data: unknown, clear: unknown) => store.logo(id, ground, data, clear))
  handle('brands:font', (_e, id: unknown, role: unknown, data: unknown, name: unknown) => store.font(id, role, data, name))
  handle('brands:use', (_e, id: unknown) => store.use(id))
  handle('brands:show', (_e, id: unknown) => shell.showItemInFolder(store.dir(id)))
  handle('brands:delete', (_e, id: unknown) => store.delete(id))
  const film = newFilmBrand(store)
  handle('brands:ofNew', async () => film.name(await project()))
  handle('brands:pick', async (_e, id: unknown) => film.pick(await project(), id))
  handle('brands:begin', async () => film.begin(await project()))
  return {
    ...store,
    serve(pathname: string): Promise<Response> | Response | null {
      if (!pathname.startsWith('/brands/')) return null
      const missing = () => new Response('Not found', { status: 404 })
      const file = store.fileAt(pathname)
      if (!file) return missing()
      return net.fetch(pathToFileURL(file).href).then((r) => {
        const headers = new Headers(r.headers)
        headers.set('content-security-policy', SEALED)
        headers.set('x-content-type-options', 'nosniff')
        return new Response(r.body, { status: r.status, headers })
      }, missing)
    },
  }
}
