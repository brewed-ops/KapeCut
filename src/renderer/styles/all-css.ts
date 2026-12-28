import { readdirSync, readFileSync } from 'node:fs'

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const root = new URL('..', import.meta.url)

/** One stylesheet of this folder, without comments. */
export const css = (file: string) => strip(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8'))

/** Every rule of the app, whichever folder its stylesheet is in: all but the tokens and the fonts. Without comments. */
export const appCss = () =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.css') && !/(tokens|fonts)\.css$/.test(f))
    .sort()
    .map((f) => strip(readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8')))
    .join('\n')
