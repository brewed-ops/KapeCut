/** Where the updater is, as main sends it to Settings (#138). `out` is the Mac's: told, with the line that installs it. */
export type UpdateStatus =
  | { state: 'idle' | 'off' | 'checking' | 'latest' }
  | { state: 'available' | 'out' | 'ready'; version: string }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'error'; message: string }

/** What a Mac user types in Terminal to install KapeCut or its newest version, as on the site and in the README. macOS stops a copy downloaded in a browser. */
export const MAC_LINE = 'curl -fsSL https://kapecut.brewedops.cloud/install.sh | bash'
