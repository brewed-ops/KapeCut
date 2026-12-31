import { copyFile, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { ENGINE, MODEL } from '../renderer/cut-out/job'
import { fetched, hashOf, type Fixed, type Net } from './fetched'
import { move } from './owned-writes'

// What cuts out the speaker (ADR 0033): an engine that runs in a page, and the model it runs. Fetched once, when somebody first asks for a cut-out, into KapeCut's
// own folder, the same files for every computer. No picture ever leaves this computer.

const engine = (name: string, bytes: number, sha256: string): Fixed => ({ name, addresses: ['https://cdn.jsdelivr.net/npm', 'https://unpkg.com'].map((host) => `${host}/onnxruntime-web@1.31.1/dist/${name}`), bytes, sha256 })
/** Another one: change its line, the notice in resources/licences/cut-out and LICENSE. */
export const CUT_OUT: Fixed[] = [
  engine(ENGINE[0], 70_742, '329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379'),
  engine(ENGINE[1], 53_457, '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302'),
  engine(ENGINE[2], 28_747_738, 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec'),
  { name: MODEL.file, addresses: ['https://huggingface.co/t04glovern/ppmattingv2-human-onnx/resolve/4bf7a0e78b8bd81d1c3e6560a1471d91251374c1/model.onnx'], bytes: 35_947_281, sha256: 'dd92d01d9696352ad5036f7f9a4c8515cb7de552f2580e29b3556cf5b9f04cc5' },
]

/** licences: the folder whose files go beside them. */
export const cutOutTools = (o: Net & { dir: string; files: Fixed[]; licences: string; tell: () => void }) =>
  fetched({
    ...o,
    called: 'What cuts out the speaker',
    space: 0, // what is fetched is what is kept
    goesOn: true,
    whole: async (folder) => {
      for (const f of o.files) {
        const file = join(folder, f.name)
        const found = await lstat(file).catch(() => null)
        if (!found?.isFile() || found.size !== f.bytes || (await hashOf(file).catch(() => '')) !== f.sha256) return false
      }
      return true
    },
    async make(from, to) {
      for (const f of o.files) await move(join(from, f.name), join(to, f.name))
      for (const name of await readdir(o.licences)) await copyFile(join(o.licences, name), join(to, name))
    },
  })
