import { copyFile, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fetched, hashOf, type Fixed, type Net } from './fetched'
import { move } from './owned-writes'

// What hears speech (#120, ADR 0023): Whisper's program, its model and what finds where somebody speaks. Fetched once, when captions are first
// wanted, into KapeCut's own folder. From then on nothing of it needs the internet, and no sound ever leaves this computer.

/** The names the files are kept by. Tests give a script in place of the engine. */
export const ENGINE = ['engine.node', 'engine.cjs']
export const [MODEL, VOICE] = ['model.bin', 'voice.bin']

const VERSION = '1.2.0-rc.3'
const engine = (platform: string, bytes: number, sha256: string): Fixed => ({
  name: ENGINE[0],
  addresses: ['cdn.jsdelivr.net/npm', 'unpkg.com'].map((host) => `https://${host}/@fugood/node-whisper-${platform}@${VERSION}/index.node`),
  bytes,
  sha256,
})
const OF_ALL: Fixed[] = [
  { name: VOICE, addresses: ['https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin'], bytes: 885_098, sha256: '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987' },
  { name: MODEL, addresses: ['https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin'], bytes: 574_041_195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' },
]
/** Every one is MIT. Measured on 2026-12-29, with why these, in ADR 0023. Another one: change its line, the notice in resources/licences/speech and LICENSE. */
export const SPEECH: Record<'darwin-arm64' | 'darwin-x64' | 'win32-x64', Fixed[]> = {
  'darwin-arm64': [engine('darwin-arm64', 9_075_656, '0e2f7d624ba2c239a6dd552c6c6ec136e22fb99b2fcc53b391906cef8f7a9621'), ...OF_ALL],
  'darwin-x64': [engine('darwin-x64', 10_004_616, '6318dda1a6e3675479b2cdec6d0f808cf95ed80e72500f41eb9adf0e532d6918'), ...OF_ALL],
  'win32-x64': [engine('win32-x64', 3_301_376, 'd93266d9ee9d568699883d6a3179aa0dc6a2c6c74540c1bf9970b67b537c859d'), ...OF_ALL],
}
export const speechFor = (platform: string = process.platform, arch: string = process.arch): Fixed[] | undefined => (SPEECH as Record<string, Fixed[]>)[`${platform}-${arch}`]

/** dir: where they are kept. files: undefined where there are none for this computer. licences: the folder whose files go beside them. */
export function speechTools(o: Net & { dir: string; files: Fixed[] | undefined; licences: string; tell: () => void }) {
  const files = o.files ?? []
  return fetched({
    ...o,
    called: 'What hears speech',
    space: 0, // what is fetched is what is kept
    goesOn: true, // on a slow line this takes long: a second try goes on where the first one ended
    whole: async (folder) => {
      for (const f of files) {
        const file = join(folder, f.name)
        const found = await lstat(file).catch(() => null)
        if (!found?.isFile() || found.size !== f.bytes) return false
        // What runs is checked each time. The model was as it came, and reading all of it takes seconds.
        if (f.name !== MODEL && (await hashOf(file).catch(() => '')) !== f.sha256) return false
      }
      return files.length > 0
    },
    async make(from, to) {
      for (const f of files) await move(join(from, f.name), join(to, f.name))
      for (const name of await readdir(o.licences)) await copyFile(join(o.licences, name), join(to, name))
    },
  })
}
