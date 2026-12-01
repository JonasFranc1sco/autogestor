import { contextBridge } from 'electron'

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', {
      platform: process.platform,
    })
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-expect-error (define in dts if needed)
  window.electron = {
    platform: process.platform,
  }
}
