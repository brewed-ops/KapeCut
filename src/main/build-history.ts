import { asHistory, MOST_BYTES, type History } from '../renderer/replay/story'
import { filmPath, putFile } from './film/files'
import { readText } from './owned-writes'

// How the open film was made, for its Replay build (ADR 0026): what each save changed, by whom and when. The page works it out, as only it
// has the Scenes open; here it is kept, in the hidden folder of the Project. No Export and no Template ever has a file of that folder.
const FILE = 'history.json'

let unread: string | undefined // it could not be read when its film was opened: what the page made since does not have what is in it
/** null: none yet, or not one of ours. Anyone can write there: checked. Throws while another program holds it. */
export async function readHistory(project: string): Promise<History | null> {
  const file = filmPath(project, FILE)
  unread = file
  const text = await readText(file)
  unread = undefined
  try {
    return asHistory(JSON.parse(text))
  } catch {
    return null
  }
}

let line: Promise<unknown> = Promise.resolve()
/** Writes it whole, one after the other. Throws on anything that is no history, or too big to keep. */
export function writeHistory(project: string, json: unknown): Promise<void> {
  const mine = line.then(async () => {
    const history = asHistory(json)
    if (!history) throw new Error('That is no history of a film')
    const text = `${JSON.stringify(history)}\n`
    if (Buffer.byteLength(text) > MOST_BYTES) throw new Error('The history of this film is too big to keep')
    const file = filmPath(project, FILE)
    if (file === unread) throw new Error('How this film was made could not be read when it was opened, so nothing is written over it')
    await putFile(file, text)
  })
  line = mine.catch(() => {})
  return mine
}
