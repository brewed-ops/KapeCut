import type { Agent, Checks, Media } from '../../main/setup-checks'

export type Os = 'win' | 'mac' | 'linux'
/** From navigator.platform: "Win32", "MacIntel", "Linux x86_64". */
export const osOf = (platform: string): Os => (platform.startsWith('Win') ? 'win' : platform.startsWith('Mac') ? 'mac' : 'linux')

/** One line of the Setup window: a failing row carries its fix, a command to copy or the skill's state for its button. An optional row never blocks, and says in a word or two why not. */
export type Row = { id: string; name: string; ok: boolean; optional?: string; detail: string; command?: string; skill?: 'missing' | 'outdated' }

const [LATER, FETCHED] = ['Not needed yet', 'Fetched when you need it']

const FFMPEG = { win: 'winget install Gyan.FFmpeg', mac: 'brew install ffmpeg', linux: 'sudo apt install ffmpeg' }
const BROWSER = { win: 'winget install Google.Chrome', mac: 'brew install --cask google-chrome', linux: 'sudo snap install chromium' }
// The native installer: needs no Node, updates itself. Wrapped in powershell so cmd runs it too.
const CLAUDE = { win: 'powershell -c "irm https://claude.ai/install.ps1 | iex"', mac: 'curl -fsSL https://claude.ai/install.sh | bash', linux: 'curl -fsSL https://claude.ai/install.sh | bash' }
// Homebrew's own one-line installer (brew.sh): the Mac's brew rows need it first.
export const BREW = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'

/** Every row's install command by OS: the one table the rows show and main's Run runs. */
const COMMANDS: Record<string, Partial<Record<Os, string>>> = { ffmpeg: FFMPEG, agent: CLAUDE, browser: BROWSER, brew: { mac: BREW } }

/** The command for a row id from the page, or null: Run never takes the command itself, only the id. */
export const installCommand = (id: unknown, os: Os) => (typeof id === 'string' && Object.hasOwn(COMMANDS, id) && COMMANDS[id][os]) || null

// A row fixed by running a command: the command shows only while it fails.
const tool = (id: string, name: string, ok: boolean, detail: string, command: string): Row => ({ id, name, ok, detail, command: ok ? undefined : command })

/** The ffmpeg row's text, also what Export says when it cannot start. */
export function ffmpegDetail(c: Media) {
  if (c.ffmpeg) return c.ffprobe ? `ffmpeg ${c.ffmpegVersion} and ffprobe on PATH` : 'ffprobe is not on PATH. It comes with ffmpeg'
  if (c.ffmpegVersion === 'unknown') return 'ffmpeg runs but names no version. Export needs 4.4 or newer'
  return c.ffmpegVersion ? `ffmpeg ${c.ffmpegVersion} is too old. Export needs 4.4 or newer` : 'ffmpeg is not on PATH. Export encodes the MP4 with it'
}

/** How the Setup window names each of main's AGENTS (setup.test.ts holds the two lists equal). */
export const AGENT_NAMES: Record<Agent, string> = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', gemini: 'Gemini CLI', grok: 'Grok CLI', 'cursor-agent': 'Cursor Agent' }

/** Every row ok or optional: the Setup window lets the user in (main's allPass, held equal in setup.test.ts). */
export const passes = (rows: Row[]) => rows.every((r) => r.ok || r.optional)

export function setupRows(c: Checks, os: Os): Row[] {
  const rows: Row[] = [
    // Where KapeCut fetches it by itself there is nothing to do (#121).
    c.gets && !(c.ffmpeg && c.ffprobe)
      ? { id: 'ffmpeg', name: 'Video tools', ok: false, optional: FETCHED, detail: 'KapeCut gets them by itself when a Project opens' }
      : tool('ffmpeg', 'ffmpeg 4.4+', c.ffmpeg && c.ffprobe, ffmpegDetail(c), FFMPEG[os]),
    // With none found, Claude Code is the suggested install (ADR 0008).
    // Optional: who has none connects one inside KapeCut when it is needed (connect/connect-ui.ts, #113).
    { ...tool('agent', 'Your AI', !!c.agent, c.agent ? `${AGENT_NAMES[c.agent]} on PATH` : 'KapeCut gets it when you press Start', CLAUDE[os]), optional: FETCHED },
    {
      id: 'skill',
      name: 'KapeCut skill',
      ok: c.skill === 'current',
      optional: c.skill === 'outdated' ? 'Another version' : LATER,
      detail: { current: 'In ~/.claude/skills, the same as this KapeCut', missing: 'Lets Claude Code load the KapeCut instructions as a skill', outdated: 'Your copy in ~/.claude/skills differs from this KapeCut' }[c.skill],
      skill: c.skill === 'current' ? undefined : c.skill,
    },
    { ...tool('browser', 'Chrome or Edge', c.browser, c.browser ? 'Installed' : 'Not found. An AI program you start yourself checks its Scenes with it', BROWSER[os]), optional: LATER },
  ]
  // A Mac with a brew command to run but no brew: Homebrew first. Every Mac brew row's command starts with `brew `.
  if (os === 'mac' && !c.brew && rows.some((r) => r.command?.startsWith('brew ')))
    rows.unshift(tool('brew', 'Homebrew', false, 'Not found. The brew commands below need it first', BREW))
  return rows
}

const OS_NAME = { win: 'Windows', mac: 'macOS', linux: 'Linux' }

/**
 * The Setup prompt (GLOSSARY, #113): the failing rows' own commands, for the Agent to run. Null while
 * no Agent is found (nothing to run it) or no failing row has a command (the skill keeps its own button).
 */
export function setupPrompt(rows: Row[], os: Os): string | null {
  const fix = rows.filter((r) => r.command && r.id !== 'brew')
  if (!fix.length || fix.some((r) => r.id === 'agent')) return null
  const brew = rows.some((r) => r.id === 'brew') ? "Homebrew is not installed: I install it myself first (Run on its row in KapeCut's Setup window), then you run the brew commands.\n" : ''
  return `KapeCut needs these tools on this ${OS_NAME[os]} computer. Run each install command in a terminal and check it worked:
${fix.map((r) => `- ${r.name} (${r.detail}): ${r.command}`).join('\n')}
${brew}A tool that is there but too old: upgrade it and make sure the new one comes first on PATH.
A command that stops for my password (sudo) or an agreement (winget): give it to me to run in my own terminal.
When they are all installed, tell me to press Re-check in KapeCut's Setup window.`
}
