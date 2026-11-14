import { contextBridge, ipcRenderer } from 'electron';

const call = async (ch: string, ...a: unknown[]) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) { const e: any = new Error(r.error); e.detail = r.detail; throw e; }
  return r.value;
};
const channels = ['state', 'project:choose', 'project:open', 'assets:list', 'asset:load', 'asset:exists', 'asset:save', 'asset:saveWorking', 'asset:revision', 'asset:flag', 'audit', 'engine:choose', 'engine:shader', 'export', 'reveal', 'import:obj', 'providers:list', 'providers:update', 'providers:revoke', 'providers:complete', 'capture:save', 'capture:done', 'engine:host:start', 'engine:host:frame', 'engine:host:stop', 'engine:host:startDoc'] as const;
contextBridge.exposeInMainWorld('forge', {
  invoke: (ch: string, ...a: unknown[]) => { if (!(channels as readonly string[]).includes(ch)) throw new Error('blocked channel'); return call(ch, ...a); },
});
