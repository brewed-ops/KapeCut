import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Puts a program of that name in the folder, for PATH: it runs `script`, a file of ours for Node, in place of the real AI. */
export function fakeAgent(folder: string, script: string, name = 'claude') {
  if (process.platform === 'win32') writeFileSync(join(folder, `${name}.cmd`), `@ECHO off\r\n"${process.execPath}" "${script}" %*\r\n`)
  else writeFileSync(join(folder, name), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 })
}
