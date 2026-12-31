import { $ } from '../dom'
import { commandNow, keysOf, runCommand, watchCommands, type CommandId } from '../menus/commands'

/** The tools above the Timeline: each is a command of the menus, greyed when that is. Its title has the command's whole name and its keys. */
export function wireTools() {
  const mac = document.documentElement.dataset.platform === 'darwin'
  const tools = [...$('tl-tools').querySelectorAll<HTMLButtonElement>('[data-command]')].map((button) => ({ button, id: button.dataset.command as CommandId }))
  for (const { button, id } of tools) button.addEventListener('click', () => runCommand(id))
  const draw = () => {
    for (const { button, id } of tools) {
      const { label, enabled } = commandNow(id)
      button.disabled = !enabled
      button.title = `${label} (${keysOf(id, mac)})`
    }
  }
  watchCommands(draw)
  draw()
}
