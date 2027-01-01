import { clipboard } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NO_STUDY, type Study } from '../renderer/new-project/teardown'
import type { Teardown } from './study/shape'
import type { AgentName } from './agents'
import { handle } from './app-sender'
import { FOLLOW } from './brief'
import { stoppedEnd, studyOnDisk, studyVideo, wrongSays, type Agents } from './study-run'
import { TEARDOWN } from './teardown'

/**
 * The page's side of the study (#117): one at a time, on the open Project, only for a button the user pressed. A page that reloads keeps it.
 * ready: throws a sentence when that Agent cannot start now.
 */
export function handleStudy(o: { project: () => string | null; agents: Agents & { ready: (name: unknown) => { agent: AgentName } }; tell: (study: Study) => void; tools: (signal: AbortSignal) => Promise<void>; instead: (signal: AbortSignal) => Promise<boolean> }) {
  let now: { project: string; stop: AbortController; over: Promise<void> } | undefined
  let last: { project: string; study: Study } | undefined

  handle('study:get', async () => {
    const dir = o.project()
    if (!dir) return NO_STUDY
    if (now && last?.project === dir) return last.study
    // What is on the disk counts, as the video may be another one by now. How the last one ended goes with its own video only.
    const kept = await studyOnDisk(dir)
    return last?.project === dir && kept.at === 'describing' && last.study.at === 'describing' && last.study.teardown?.key === kept.teardown?.key ? last.study : kept
  })
  handle('study:start', (_e, name: unknown) => {
    const project = o.project()
    if (!project) throw new Error('No Project open')
    if (now) throw new Error('KapeCut is still studying your video')
    const { agent } = o.agents.ready(name)
    const stop = new AbortController()
    const tell = (study: Study) => {
      last = { project, study }
      o.tell(study)
    }
    const over = studyVideo(project, agent, { agents: o.agents, signal: stop.signal, tell, ready: o.tools, instead: o.instead })
      .catch((e) => {
        const study = last?.project === project ? last.study : NO_STUDY
        if (!stop.signal.aborted) console.error('[kapecut] The study ended:', e)
        tell({ ...study, working: false, looking: null, ...(stop.signal.aborted ? { end: stoppedEnd(!!study.teardown) } : { wrong: `${wrongSays(e)}.` }) })
      })
      .finally(() => (now = undefined))
    now = { project, stop, over }
  })
  const stop = async () => {
    const mine = now
    mine?.stop.abort()
    await mine?.over
  }
  handle('study:stop', stop)
  handle('study:copy', async () => {
    const project = o.project()
    // What the screen shows, from the file: too long for the clipboard's own way in when the video is.
    if (project) clipboard.writeText(JSON.stringify((JSON.parse(await readFile(join(project, FOLLOW, TEARDOWN), 'utf8')) as Teardown).moments, null, 2))
  })
  return { busy: () => !!now, stop }
}
