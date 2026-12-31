import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('mulsaDesktop', {
  isElectron: true,
  platform: process.platform,
})
