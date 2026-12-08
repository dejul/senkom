import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld(
  'senkomRecovery',
  Object.freeze({
    unlock: (pin: string) => ipcRenderer.invoke('recovery:unlock', pin),
    status: () => ipcRenderer.invoke('recovery:status'),
    openSettings: () => ipcRenderer.invoke('recovery:open-settings'),
    restoreDirect: (request: { expectedRevision: string }) =>
      ipcRenderer.invoke('recovery:restore-direct', request),
    lock: () => ipcRenderer.invoke('recovery:lock'),
  }),
);
