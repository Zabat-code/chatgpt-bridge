import { ipcRenderer } from 'electron';
import { InstallXhrPatch } from './XhrPatch';
import { SendPrompt, SendImagePrompt, WaitForReady } from './ChatGPTUi';

InstallXhrPatch(ipcRenderer);

ipcRenderer.on('bridge:send-prompt', (_event, text: string) => {
  SendPrompt(text, ipcRenderer);
});

ipcRenderer.on('bridge:send-image-prompt', (_event, text: string) => {
  SendImagePrompt(text, ipcRenderer);
});

// Cuando el preload detecta una URL de imagen DALL-E, la reenvía al main
ipcRenderer.on('bridge:image-ready', (_event, url: string) => {
  ipcRenderer.send('bridge:image-url', url);
});

ipcRenderer.on('bridge:image-timeout', (_event, msg: string) => {
  ipcRenderer.send('bridge:image-error', msg);
});

window.addEventListener('load', () => {
  setTimeout(() => WaitForReady(ipcRenderer), 2000);
});
