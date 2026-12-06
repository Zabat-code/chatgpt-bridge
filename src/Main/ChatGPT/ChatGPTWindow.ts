import { BrowserWindow, ipcMain, app } from 'electron';
import * as path from 'path';
import { CHATGPT_URL } from '../App/Constants';
import { State } from '../App/State';
import { ProcessQueue } from '../Server/RequestQueue';
import { FinishStream, FlushStream, EmitThinking } from './StreamHandler';
import { RefreshTrayMenu } from '../App/TrayManager';

export function CreateChatGPTWindow(): BrowserWindow {
  const preloadPath = path.join(__dirname, '..', '..', 'Preload', 'PreloadEntry.js');
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: true,
    title: 'ChatGPT Bridge',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: false,
      nodeIntegration: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  win.webContents.setMaxListeners(30);
  win.loadURL(CHATGPT_URL);
  win.maximize();
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[chatgpt-bridge] chatgpt renderer gone: ${details.reason} (${details.exitCode})`);
    State.chatgptReady = false;
    RefreshTrayMenu();
    State.responseInProgress = false;
    State.streamDone = true;
    if (State.streamTimer) { clearInterval(State.streamTimer); State.streamTimer = null; }
    if (State.currentStreamRes) {
      try { State.currentStreamRes.write('data: [DONE]\n\n'); State.currentStreamRes.end(); } catch (_) { }
      State.currentStreamRes = null;
    }
    State.pendingRequest = null;
    setTimeout(() => {
      if (!State.chatgptWindow || State.chatgptWindow.isDestroyed()) {
        State.chatgptWindow = CreateChatGPTWindow();
      } else {
        State.chatgptWindow.reload();
      }
    }, 1500);
  });
  win.webContents.on('unresponsive', () => {
    console.error('[chatgpt-bridge] chatgpt window unresponsive');
  });
  win.webContents.on('did-finish-load', () => { setTimeout(CheckReady, 2000); });
  win.on('close', (e) => {
    if (State.chatgptReady) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => {
    State.chatgptWindow = null;
    if (!State.chatgptReady) { app.quit(); }
  });
  return win;
}

function CheckReady(): void {
  if (!State.chatgptWindow || State.chatgptWindow.isDestroyed()) return;
  State.chatgptWindow.webContents.executeJavaScript(`
    (function() {
      var ta = document.querySelector('textarea[data-testid="prompt-textarea"], div[contenteditable="true"][data-testid="prompt-textarea"], div[contenteditable="true"][aria-label*="Message"]');
      return !!(ta && !window.location.href.includes('/sign') && !window.location.href.includes('/login'));
    })()
  `).then((ready: boolean) => {
    if (ready && !State.chatgptReady) {
      State.chatgptReady = true;
      RefreshTrayMenu();
      ProcessQueue();
    } else if (!ready) {
      setTimeout(CheckReady, 3000);
    }
  }).catch(() => { setTimeout(CheckReady, 3000); });
}

export function RegisterIpcHandlers(): void {
  ipcMain.on('bridge:ready', () => {
    State.chatgptReady = true;
    RefreshTrayMenu();
    ProcessQueue();
  });

  ipcMain.on('bridge:chunk', (_e, text: string) => {
    if (!State.currentStreamRes || State.streamDone) return;
    State.fullResponseText += text;
    State.streamBuffer += text;
    if (!State.streamTimer) {
      State.streamTimer = setInterval(() => {
        FlushStream();
        if (State.streamDone && State.streamTimer) {
          clearInterval(State.streamTimer);
          State.streamTimer = null;
        }
      }, 50);
    }
  });

  ipcMain.on('bridge:thinking', (_e, text: string) => {
    if (!State.currentStreamRes || State.streamDone) return;
    EmitThinking(text);
  });

  ipcMain.on('bridge:done', () => { FinishStream(); });
  ipcMain.on('bridge:error', (_e, err: string) => { FinishStream(err); });
  ipcMain.on('bridge:diag', (_e, d: { rawLen: number; rawTail: string }) => {
    console.log(`[bridge:diag] rawLen=${d && d.rawLen} rawTail=${JSON.stringify(d && d.rawTail)}`);
  });
}
