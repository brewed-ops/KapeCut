import { chmodSync } from 'node:fs'

// For tests: a file that cannot be read, as one is on Windows while a virus scanner or a sync program has it. Not on Windows itself, where no mode does that.
export const canHold = process.platform !== 'win32' && process.getuid?.() !== 0
/** Holds the file. Resolves to what lets it go. */
export const hold = (file: string) => (chmodSync(file, 0), () => chmodSync(file, 0o644))
