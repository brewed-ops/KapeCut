import { app } from 'electron'

/**
 * The environment variables that the tests, the screenshots and `npm run dev` set to change how KapeCut starts. A packaged app ignores them: any program
 * could set them, to have a folder opened without the question of ADR 0024 or the app's own page loaded from another address.
 * All but KAPECUT_HIDDEN, which scripts/smoke-packaged.mjs needs: without it, testing a packaged app puts a window over the developer's work and takes
 * the keyboard. All it does is hide the window and mute the Crew.
 */
export const switches: NodeJS.ProcessEnv = app.isPackaged ? { KAPECUT_HIDDEN: process.env.KAPECUT_HIDDEN } : process.env
