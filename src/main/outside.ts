import { app, session, type WebContents } from 'electron'

// Scenes are code of an AI, or of whoever made the Project. They get no way out to the internet and no camera, microphone or anything else of
// the computer (ADR 0024). KapeCut's own page is under the same rules: it asks for nothing of either.

/**
 * What a page of ours may load: files of the app and of the Project, and what it makes itself (data:, blob:). Scripts and styles in the page, eval and
 * WASM stay allowed, as Scenes and the libraries they bring use them. dev: the address of Vite, whose page keeps a socket to it.
 */
export const policy = (dev?: string) =>
  [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:",
    "style-src 'self' 'unsafe-inline' data: blob:",
    `connect-src 'self' data: blob:${dev ? ` ${dev.replace(/^http/, 'ws')}` : ''}`,
    "frame-src 'self' blob:",
    "object-src 'none'",
    "form-action 'self'",
    "base-uri 'self'",
  ].join('; ')

export function withPolicy(r: Response, dev?: string) {
  const headers = new Headers(r.headers)
  headers.append('content-security-policy', policy(dev)) // beside a stricter one of its own (a Brand's logo): both hold
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
}

/** No page gets to ask for a permission, in any session, but the film may have the whole screen when the user presses for it: never a Scene, which is a page in the page. Before the first window. */
export const refusePermissions = () =>
  app.on('session-created', (s) => {
    s.setPermissionRequestHandler((_page, what, answer, { isMainFrame }) => answer(what === 'fullscreen' && isMainFrame))
    s.setPermissionCheckHandler(() => false)
  })

/**
 * The second wall, for what no policy covers (a `preconnect`, WebRTC): the pages' own session has a proxy that is not there, so nothing in it reaches
 * an address or even asks for its name. What KapeCut fetches itself goes over `ownSession`. Addresses of this computer pass a proxy by: the policy stops those.
 */
export async function shutIn(page: WebContents) {
  page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  await page.session.setProxy({ mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:9' })
}

/**
 * A session beside the pages' own. It has a folder of its own: one in memory only writes its settings over the app's (`Preferences`), and the last to
 * save wins (Electron 45). empty: nothing of the last time is in it any more.
 */
export function sessionBeside(name: string) {
  const beside = session.fromPartition(`persist:${name}`, { cache: false })
  const empty = beside.clearStorageData().catch((e) => console.error(`[kapecut] ${name} could not be emptied:`, e))
  return { beside, empty }
}

let downloads: Electron.Session | undefined
/** Where KapeCut's own downloads go through: Chromium's network, which knows the computer's proxy. No page is ever in it. */
export const ownSession = () => (downloads ??= sessionBeside('kapecut-downloads').beside)
