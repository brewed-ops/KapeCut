// What is new in this version, from CHANGELOG.md, the one place it is written (docs/agents/release.md).
//   node scripts/release-notes.mjs <file>   its lines, for the update feed: `npm run dist` puts them in latest.yml and latest-mac.yml
//   node scripts/release-notes.mjs --page   the text of the Release page: the same lines, then how to install. Printed, to be handed to `gh release edit`
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const part = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n').split(/^## /m).find((p) => p.startsWith(`${version} - `))
if (!part) throw new Error(`CHANGELOG.md has nothing about ${version}`)
const lines = part.slice(part.indexOf('\n')).trim()

const install = `## Install

**Windows 10 or 11:** download \`KapeCut-Setup-${version}.exe\` below and open it. If Windows shows **Windows protected your PC**, click **More info**, then **Run anyway**: the installer is not signed.

**Mac, Intel or Apple silicon:** open Terminal, paste this line and press Return:

\`\`\`sh
curl -fsSL https://kapecut.brewedops.cloud/install.sh | bash
\`\`\``

const to = process.argv[2]
if (to === '--page') console.log(`## What is new\n\n${lines}\n\n${install}`)
else if (to) (mkdirSync(dirname(to), { recursive: true }), writeFileSync(to, `${lines}\n`))
else throw new Error('Say where: a file, or --page')
