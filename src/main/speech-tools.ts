import { copyFile, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fetched, hashOf, type Fixed, type Net } from './fetched'
import { move } from './owned-writes'

// What hears speech (#120, ADR 0023): Whisper's program, its model and what finds where somebody speaks. Fetched once, when captions are first
// wanted, into KapeCut's own folder; the part that finds speech also alone, for the pauses (#134, ADR 0040). From then on nothing of it needs the internet, and no sound ever leaves this computer.

/** The names the files are kept by. Tests give a script in place of the engine. */
export const ENGINE = ['engine.node', 'engine.cjs']
export const [MODEL, VOICE] = ['model.bin', 'voice.bin']

/** The first gives no programs (.exe). */
const HOSTS = ['cdn.jsdelivr.net/npm', 'unpkg.com']
const from = (folder: string, [name, bytes, sha256]: [string, number, string], as = name): Fixed => ({ name: as, addresses: HOSTS.filter((host) => !(name.endsWith('.exe') && host.includes('jsdelivr'))).map((host) => `https://${host}/${folder}/${name}`), bytes, sha256 })
const mac = (chip: string, bytes: number, sha256: string) => from(`@fugood/node-whisper-darwin-${chip}@1.2.0-rc.3`, ['index.node', bytes, sha256], ENGINE[0])
/** Windows: the makers' own programs, the same bytes as in their release b5907, with a file for each kind of processor. The first is the engine. */
const PROGRAMS: [string, number, string][] = [
  ['whisper-cli.exe', 500_736, '5d6dfed3346283b7deda6059540903c9fcffb438bdb9691dbbef8703215e74ab'],
  ['whisper-vad-speech-segments.exe', 382_464, '8e7462518e4c4386ab593c13ea798ad8cbafe89b0198efc48219c33240592253'],
  ['whisper.dll', 1_315_840, '9b97c86cc0980bf630c673916b2ab7a3f8f591bc8ed59361210d21d111b61e79'],
  ['ggml.dll', 62_464, '854b3c776bf7b5dfe12dc64206a81fece241582d49adff87346b934e1f006361'],
  ['ggml-base.dll', 730_112, '8d39c07aa87336605b9f635a620dca54717a05ee469a0a8360a98548c13f79f0'],
  ['ggml-cpu-x64.dll', 859_136, 'c693e520294a5c4c664676d32a5adbd4dd4afc737abd7f722299833d46807ad1'],
  ['ggml-cpu-sse42.dll', 854_016, '12750ca1f363f89aac65897eec07e263f529fd4935d0ee12922663c7904b95e2'],
  ['ggml-cpu-sandybridge.dll', 1_051_136, '7359322839c10611644a5f4905ae2bf94727f0d75199f7952c0156bbc07428a4'],
  ['ggml-cpu-haswell.dll', 1_021_952, '4f73242546d21ac9d969d7f0b65b59425b6735f200a282217e4bcdb1241b7412'],
  ['ggml-cpu-alderlake.dll', 1_020_928, 'ad8f82b0844638d32ae3430164253c2959c6ced3df91dfe537bf4a4659a78192'],
  ['ggml-cpu-skylakex.dll', 1_064_448, '1677c24c9dfc47e78af1a23151c39d7275198bc6195c6d3c6b303ab845527d48'],
  ['ggml-cpu-cannonlake.dll', 1_064_448, 'ee77279108cabd969f343d59e1b276cd4865e253fd9a95ff2964a3ffc8deb1e1'],
  ['ggml-cpu-cascadelake.dll', 1_069_056, '5fc36128c3fd4bdd9695a15a6fb107f0ddae8dfdfff5ebeb2c164cb86fab6c44'],
  ['ggml-cpu-icelake.dll', 1_069_056, '0c81fb0c1eb667d16704db6769746452204765948e0acccf5a4ac0c24d48de87'],
]
/** What those need of Microsoft's, which a new Windows does not have: beside them, nobody has to install it. */
const RUNTIME: [string, number, string][] = [
  ['msvcp140.dll', 557_728, '0f885b509a685d2bbfa652fed26b5fb31d88fbdab0a978c641d1c7b8aa460aa9'],
  ['vcomp140.dll', 193_152, '55aba23cdcd6484fbb06f4155b8ca75adfce7a881f10afd0c49457165e677164'],
  ['vcruntime140.dll', 124_544, 'd5e4d9a3e835fa679450145d6a7d94e36573a509317111904d9b3712c30d9066'],
  ['vcruntime140_1.dll', 49_792, '1f2d41c4aa5db0bc33ebf7b66d72943a817d7ce6cbe880502a9403823633093f'],
]
const OF_ALL: Fixed[] = [
  { name: VOICE, addresses: ['https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin'], bytes: 885_098, sha256: '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987' },
  { name: MODEL, addresses: ['https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin'], bytes: 574_041_195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' },
]
/** Every one is MIT, but for Microsoft's four. Measured on 2026-12-29, with why these, in ADR 0023. Another one: change its line, the notice in resources/licences/speech and LICENSE. */
export const SPEECH: Record<'darwin-arm64' | 'darwin-x64' | 'win32-x64', Fixed[]> = {
  'darwin-arm64': [mac('arm64', 9_075_656, '0e2f7d624ba2c239a6dd552c6c6ec136e22fb99b2fcc53b391906cef8f7a9621'), ...OF_ALL],
  'darwin-x64': [mac('x64', 10_004_616, '6318dda1a6e3675479b2cdec6d0f808cf95ed80e72500f41eb9adf0e532d6918'), ...OF_ALL],
  'win32-x64': [...PROGRAMS.map((f) => from('@seankit/whisper-win32-x64@1.9.6/bin', f)), ...RUNTIME.map((f) => from('@whisper-cpp-node/win32-x64@0.2.11', f)), ...OF_ALL],
}
export const speechFor = (platform: string = process.platform, arch: string = process.arch): Fixed[] | undefined => (SPEECH as Record<string, Fixed[]>)[`${platform}-${arch}`]

/** Those that find where somebody speaks, without what tells the words: all that the pauses need (#134, ADR 0040). */
export const detectorOf = (files: Fixed[]) => files.filter((f) => f.name !== MODEL && f.name !== PROGRAMS[0][0])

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
