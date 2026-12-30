import type { Told } from './activity'
import { MEMBERS, type Member } from './motion'
import { pageName } from './show'
import type { Past } from './steps'

// The rows of the Crew log, from its lines. Pure; log-ui.ts shows them.

/** A Step in the log. time: '' for one from before the Project opened, which nobody saw happen. */
export type Line = Past & { time: string; told?: Told }
/** member: 'crew' when several had a hand in it. names: what a row of many is about, each once. time: '' when the row before has the same. whole: all of it, for who asks. */
export type Row = { member: Member | 'crew'; text: string; names: { member: Member; name: string }[]; time: string; at: number; whole: string }

const MOMENT = 1000 // ms between two lines written at once
const big = (s: string) => s[0].toUpperCase() + s.slice(1)

const one = ({ told, did }: Line) => (!told ? did : told.label ? `${big(told.action)} ${told.label}${told.at === undefined ? '' : `, ${told.at.toFixed(1)} s`}` : `${big(told.action)}${told.scene ? `${told.added ? '' : ','} “${pageName(told.scene)}”` : ''}`)
function many(lines: Line[]) {
  const by = new Map<string, number>()
  for (const { told } of lines) by.set(told!.action, (by.get(told!.action) ?? 0) + 1)
  const [action, n] = [...by].reduce((a, b) => (b[1] > a[1] ? b : a))
  const rest = lines.length - n
  return `${big(action)} ${n} piece${n > 1 ? 's' : ''}${rest ? `, ${rest} more change${rest > 1 ? 's' : ''}` : ''}`
}

/** The Agent's lines about the pieces of one Scene that came together are one row, where the first of them stands. */
export function rowsOf(lines: readonly Line[]): Row[] {
  const groups: Line[][] = []
  for (const line of lines) {
    const piece = !!line.told?.label && !!line.told.scene
    const pieces = groups.filter(([first]) => first.told?.label && first.told.scene === line.told?.scene).at(-1)
    if (piece && pieces && Math.abs(line.at - pieces.at(-1)!.at) <= MOMENT) pieces.push(line)
    else groups.push([line])
  }
  let clock = ''
  return groups.map((group) => {
    const [{ member, time, at }] = group
    const names = group.length > 1 ? group.map((l) => ({ member: l.member, name: l.told!.label! })).filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i) : []
    const row = { member: group.every((l) => l.member === member) ? member : ('crew' as const), text: group.length > 1 ? many(group) : one(group[0]), names, time: time === clock ? '' : time, at, whole: group.map((l) => l.did).join('\n') }
    clock = time
    return row
  })
}

/** A line kept over a reload. A Scene shares that storage and may have written anything there. */
export function asLine(l: any): Line | undefined {
  const text = (v: unknown) => v === undefined || typeof v === 'string'
  const { told } = l ?? {}
  if (!MEMBERS.includes(l?.member) || ![l.did, l.time, l.file].every((s) => typeof s === 'string') || typeof l.at !== 'number') return
  if (told !== undefined && !(told && typeof told.action === 'string' && told.action && text(told.label) && text(told.scene) && (told.at === undefined || typeof told.at === 'number'))) return
  return { ...l, moves: {} }
}
