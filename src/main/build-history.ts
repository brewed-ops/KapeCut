import { asHistory, MOST_BYTES, type History } from '../renderer/replay/story'
import { filmPath, putFile, readJson } from './film/files'

// How the open film was made, for its Replay build (ADR 0026): what each save changed, by whom and when. The page works it out, as only it
// has the Scenes open; here it is kept, in the hidden folder of the Project. No Export and no Template ever has a file of that folder.
const FILE = 'history.json'

/** null: none yet, or not one of ours. Anyone can write there: checked. */
export async function readHistory(project: string): Promise<History | null> {
  try {
    return asHistory(await readJson(filmPath(project, FILE)))
  } catch {
    return null // it leads out of the Project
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
    await putFile(filmPath(project, FILE), text)
  })
  line = mine.catch(() => {})
  return mine
}
