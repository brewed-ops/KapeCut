import { contextBridge, ipcRenderer } from 'electron'
import type { KeyBridge } from '../renderer/connect/key-bridge'

// For the window where the API key is typed (src/main/key/window.ts). No Scene ever loads there, so its bridge need not be taken.
const theme = ipcRenderer.sendSync('key:theme')
const osLight = matchMedia('(prefers-color-scheme: light)')
const paint = () => (document.documentElement.dataset.theme = theme === 'system' ? (osLight.matches ? 'light' : 'dark') : theme)
if (document.documentElement) paint()
else new MutationObserver((_, seen) => document.documentElement && (seen.disconnect(), paint())).observe(document, { childList: true })

const bridge: KeyBridge = {
  begin: () => ipcRenderer.invoke('key:begin'),
  take: (typed) => ipcRenderer.invoke('key:take', typed),
  drop: () => ipcRenderer.invoke('key:drop'),
  page: (service) => ipcRenderer.invoke('key:page', service),
  tall: (height) => ipcRenderer.invoke('key:tall', height),
  close: () => ipcRenderer.invoke('key:close'),
}
contextBridge.exposeInMainWorld('kapecutKey', bridge)
