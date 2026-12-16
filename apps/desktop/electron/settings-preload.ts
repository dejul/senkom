import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld(
  'senkomSettings',
  Object.freeze({
    unlock: (pin: string) => ipcRenderer.invoke('settings:unlock', pin),
    read: () => ipcRenderer.invoke('settings:read'),
    save: (request: unknown) => ipcRenderer.invoke('settings:save', request),
    apply: (request: unknown) => ipcRenderer.invoke('settings:apply', request),
    lock: () => ipcRenderer.invoke('settings:lock'),
  }),
);
