import { execFileSync } from 'node:child_process'
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Files as a user may have them, made up in dir: two pictures, a see-through logo, music and a font. Their paths, in that order. */
export function ownFiles(dir) {
  const at = (name) => join(dir, name)
  const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  ff('-f', 'lavfi', '-i', 'gradients=s=1600x1067:c0=0xd98c4a:c1=0x3a2417:duration=1', '-frames:v', '1', at('counter-in-the-morning.jpg'))
  ff('-f', 'lavfi', '-i', 'gradients=s=1080x1350:c0=0x27443c:c1=0xe9d9b8:duration=1', '-frames:v', '1', at('two-cups.png'))
  writeFileSync(at('kape-corner-logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><circle cx="200" cy="200" r="180" fill="#d98c4a"/><path d="M110 150h150v90a60 60 0 0 1-60 60h-30a60 60 0 0 1-60-60z" fill="#fff"/><path d="M260 170h20a35 35 0 0 1 0 70h-20" fill="none" stroke="#fff" stroke-width="18"/></svg>')
  ff('-f', 'lavfi', '-i', 'sine=f=220:d=30', '-f', 'lavfi', '-i', 'sine=f=330:d=30', '-filter_complex', 'amix=2,tremolo=f=2:d=0.6', at('slow-morning.mp3'))
  copyFileSync('src/renderer/styles/fonts/archivo-black-latin.woff2', at('shop-sign.woff2'))
  return ['counter-in-the-morning.jpg', 'two-cups.png', 'kape-corner-logo.svg', 'slow-morning.mp3', 'shop-sign.woff2'].map(at)
}
