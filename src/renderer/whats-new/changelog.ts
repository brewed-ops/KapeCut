/** A line of what is new. lead: what it is in a few words, the bold start of the line. */
export type Line = { lead: string; more: string }
export type Version = { version: string; date: string; lines: Line[] }

const parts = (v: string) => v.split('.').map(Number)
/** Whether version a is newer than b. Both are three numbers. */
export function newer(a: string, b: string) {
  const [x, y] = [parts(a), parts(b)]
  const at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}

const MAX_LINES = 20
const MAX_LETTERS = 400
/** Markdown to the letters a reader sees: a link keeps its words and loses its address. What is left is only ever shown as text. */
const plain = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '') // also what turns the reading direction around
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LETTERS)

/** The "- " lines of a piece of Markdown, each with its bold start apart. Takes any text: a release's notes come from outside. */
export function linesOf(markdown: string): Line[] {
  const lines = markdown.slice(0, 20_000).split(/\r?\n/).filter((l) => /^[-*] \S/.test(l)).slice(0, MAX_LINES)
  return lines.map((l) => {
    const [, lead, more] = /^\*\*(.+?)\*\*(.*)$/.exec(l.slice(2).trim()) ?? [null, '', l.slice(2)]
    return { lead: plain(lead), more: plain(more) }
  }).filter((l) => l.lead || l.more)
}

/** CHANGELOG.md, newest first: "## 0.2.0 - 2026-12-31", then a line for each thing that is new. */
export function versionsOf(changelog: string): Version[] {
  return changelog.split(/^## /m).slice(1).map((part) => {
    const [head, ...rest] = part.split('\n')
    const [version, date = ''] = head.trim().split(' - ')
    return { version, date, lines: linesOf(rest.join('\n')) }
  })
}

/** Those that came after `since`, up to the one in use; with null only that one. */
export const versionsSince = (all: Version[], since: string | null, now: string) =>
  all.filter((v) => (since === null ? v.version === now : newer(v.version, since) && !newer(v.version, now)))

/** A date as people write it, "31 December 2026". */
export const dayOf = (date: string) =>
  /^\d{4}-\d\d-\d\d$/.test(date) ? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''
