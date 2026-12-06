import { app } from 'electron';
import { CreateChatGPTWindow, RegisterIpcHandlers } from '../ChatGPT/ChatGPTWindow';
import { StartServer } from '../Server/ApiServer';
import { CreateTray } from './TrayManager';
import { State } from './State';

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (State.chatgptWindow && !State.chatgptWindow.isDestroyed()) {
      State.chatgptWindow.show();
      State.chatgptWindow.focus();
    }
  });
}

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.on('render-process-gone', (_event, _webContents, details) => {
  console.error(`[chatgpt-bridge] render-process-gone: ${details.reason} (${details.exitCode})`);
});
app.on('child-process-gone', (_event, details) => {
  console.error(`[chatgpt-bridge] child-process-gone: ${details.type} ${details.reason} (${details.exitCode})`);
});

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    State.chatgptWindow = CreateChatGPTWindow();
    RegisterIpcHandlers();
    StartServer();
    CreateTray(() => {
      if (!State.chatgptWindow || State.chatgptWindow.isDestroyed()) {
        State.chatgptWindow = CreateChatGPTWindow();
      } else {
        State.chatgptWindow.show();
        State.chatgptWindow.focus();
      }
    });
  });
}

app.on('window-all-closed', () => { });

app.on('before-quit', () => {
  if (State.chatgptWindow && !State.chatgptWindow.isDestroyed()) {
    State.chatgptWindow.destroy();
  }
  if (State.tray) {
    State.tray.destroy();
    State.tray = null;
  }
});

app.on('activate', () => {
  if (!gotSingleInstanceLock) return;
  if (!State.chatgptWindow || State.chatgptWindow.isDestroyed()) {
    State.chatgptWindow = CreateChatGPTWindow();
  } else {
    State.chatgptWindow.show();
  }
});
