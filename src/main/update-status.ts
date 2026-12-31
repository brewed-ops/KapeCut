/** A newer version. notes: what is new in it, in Markdown from the feed, so text from outside: the page shows it as plain text. quiet: the user said Later. */
type Newer = { version: string; notes?: string; quiet?: true }
/** Where the updater is, as main sends it to the page (#138). `out` is for a Mac where KapeCut cannot put the new version in its own place: told, with the line
 *  that installs it, and why. An error with a version: getting or installing that one failed. byLine: the line is a way out of it. */
export type UpdateStatus =
  | { state: 'idle' | 'off' | 'checking' | 'latest' }
  | ({ state: 'available' | 'ready' } & Newer)
  | ({ state: 'out'; why?: string } & Newer)
  | ({ state: 'downloading'; percent: number } & Newer)
  | ({ state: 'error'; message: string; byLine?: true } & Partial<Newer>)

/** What a Mac user types in Terminal to install KapeCut or its newest version, as on the site and in the README. macOS stops a copy downloaded in a browser. */
export const MAC_LINE = 'curl -fsSL https://kapecut.brewedops.cloud/install.sh | bash'
