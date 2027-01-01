import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { ProgramName } from './agents'

/**
 * A computer for the tests of Connect your AI (#112), all under root: a home, a bin for PATH and a stand-in of the maker's
 * installer, handed over by a curl of its own or, on Windows, by what `web` puts before the maker's line. No test runs a real
 * installer or sign-in.
 */
export function standInComputer(root: string) {
  const [home, bin] = [join(root, 'home & co'), join(root, 'bin')]
  for (const dir of [home, bin]) mkdirSync(dir, { recursive: true })
  const script = resolve('src/main/stand-in-maker.mjs')
  const put = (dir: string, agent: string) => {
    mkdirSync(dir, { recursive: true })
    if (process.platform === 'win32') return writeFileSync(join(dir, `${agent}.cmd`), `@ECHO off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" "${script}" ${agent} %*\r\n`)
    writeFileSync(join(dir, agent), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${script}" ${agent} "$@"\n`)
    chmodSync(join(dir, agent), 0o755)
  }
  put(join(root, 'made'), 'claude')
  put(join(root, 'made'), 'codex')
  put(join(root, 'made'), 'agy')
  const curl = `#!/bin/sh
for last; do :; done
echo "curl $last" >> "$STAND_IN_HOME/calls.txt"
how=$(cat "$STAND_IN_HOME/how-install.txt" 2>/dev/null)
case "$how" in
  offline) echo "curl: (6) Could not resolve host: example.com" >&2; exit 6 ;;
  blocked) echo "echo 'mkdir: Permission denied' >&2; exit 1"; exit 0 ;;
  broken) echo "echo hello; exit 0"; exit 0 ;;
esac
case "$last" in *claude*) agent=claude ;; *antigravity*) agent=agy ;; *) agent=codex ;; esac
cat <<SCRIPT
echo "==> Downloading Codex CLI"
mkdir -p "\\$HOME/.local/bin" "\\$HOME/.claude/downloads"
mkdir -p "\\$HOME/.cache/antigravity/staging"
if [ $agent = agy ]; then at="\\$HOME/.cache/antigravity/staging/x"; elif [ $agent = claude ]; then at="\\$HOME/.claude/downloads/x"; else at="\\$TMPDIR/x"; fi
head -c 3000000 /dev/zero > "\\$at"
while [ "$how" = slow ] && [ ! -f "$STAND_IN_HOME/go-on.txt" ]; do sleep 0.1; done
sleep 0.4
if [ $agent = agy ]; then echo "✓ Download complete and checksum verified."; elif [ $agent = claude ]; then echo "Setting up Claude Code..."; else echo "==> Installing standalone package to x"; fi
echo "\\$CODEX_NON_INTERACTIVE" > "$STAND_IN_HOME/quiet.txt"
rm "\\$at"
cp "${join(root, 'made')}/$agent" "\\$HOME/.local/bin/$agent"
SCRIPT
`
  // PowerShell takes a function before a program of its own by that name, so the maker's `irm ... | iex` runs as it is and only
  // what it fetches is ours. Slashes, which Windows takes too.
  const made = root.replaceAll('\\', '/')
  const fetched = `param($url)
$home_ = $env:STAND_IN_HOME
[IO.File]::AppendAllText("$home_/calls.txt", "irm $url\`n")
$how = if (Test-Path -LiteralPath "$home_/how-install.txt") { [IO.File]::ReadAllText("$home_/how-install.txt") }
if ($how -eq 'offline') { throw "The remote name could not be resolved: 'example.com'" }
if ($how -eq 'blocked') { return "throw 'This program is blocked by group policy.'" }
if ($how -eq 'broken') { return "'hello'" }
$env:STAND_IN_AGENT = if ($url -like '*claude*') { 'claude' } elseif ($url -like '*antigravity*') { 'agy' } else { 'codex' }
[IO.File]::ReadAllText('${made}/install.ps1')
`
  const install = `$agent = $env:STAND_IN_AGENT
$home_ = $env:STAND_IN_HOME
'==> Downloading Codex CLI'
$null = New-Item -ItemType Directory -Force "$env:USERPROFILE/.local/bin", "$env:USERPROFILE/.claude/downloads"
$at = if ($agent -eq 'claude') { "$env:USERPROFILE/.claude/downloads/x" } else { "$env:TEMP/x" }
[IO.File]::WriteAllBytes($at, (New-Object byte[] 3000000))
while ((Test-Path -LiteralPath "$home_/how-install.txt") -and -not (Test-Path -LiteralPath "$home_/go-on.txt")) { Start-Sleep -Milliseconds 100 }
Start-Sleep -Milliseconds 400
if ($agent -eq 'claude') { 'Setting up Claude Code...' } elseif ($agent -eq 'agy') { 'Antigravity CLI binary placed successfully' } else { '==> Installing standalone package to x' }
[IO.File]::WriteAllText("$home_/quiet.txt", $env:CODEX_NON_INTERACTIVE)
Remove-Item -LiteralPath $at
Copy-Item '${made}/made/*' "$env:USERPROFILE/.local/bin" -Include "$agent*"
`
  writeFileSync(join(root, 'fetched.ps1'), fetched)
  writeFileSync(join(root, 'install.ps1'), install)
  if (process.platform !== 'win32') (writeFileSync(join(bin, 'curl'), curl), chmodSync(join(bin, 'curl'), 0o755))
  return {
    home,
    bin,
    /** Windows: goes before the maker's line. */
    web: `function Invoke-RestMethod { & '${made}/fetched.ps1' $args[0] }; `,
    /** The program, there before KapeCut looks. opencode: an Agent it does not start itself, for the Setup window. */
    has: (agent: ProgramName | 'opencode') => put(bin, agent),
    signedIn: (agent: ProgramName, plan = 'plus') => writeFileSync(join(home, `${agent}-signed-in.txt`), plan),
    /** how-install: offline, blocked, broken, slow. how-login: offline, refused, browser, file (Google's keeps the sign-in in a file in its home). go-on, page-done: lets a waiting one go on. codex-version: what it says it is. codex-email, claude-email: whose the first account is. page-email: who signs in on the page. */
    set: (name: 'how-install' | 'how-login' | 'go-on' | 'page-done' | 'codex-version' | 'codex-email' | 'claude-email' | 'page-email', to: string) => writeFileSync(join(home, `${name}.txt`), to),
  }
}
