import { IpcRenderer } from 'electron';

const INPUT_SEL = 'textarea[data-testid="prompt-textarea"], div[contenteditable="true"][data-testid="prompt-textarea"], div[contenteditable="true"][aria-label*="Message"], textarea[placeholder*="Message"]';
const SEND_SEL = '[data-testid="send-button"], button[aria-label*="Send"]';
const SEND_DELAY_MS = 300;
const ELEMENT_TIMEOUT_MS = 8000;
const RETRY_DELAY_MS = 500;
const IMAGE_URL_POLL_MS = 1000;
const IMAGE_URL_POLL_MAX = 60000; // 60s máximo esperando imagen

let busy = false;
let lastHash = '';

function Sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function WaitFor(selector: string, timeout = ELEMENT_TIMEOUT_MS): Promise<Element> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const nodes = document.querySelectorAll(selector);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i] as HTMLElement;
        if (el.offsetWidth || el.offsetHeight || el.getClientRects().length) return resolve(el);
      }
      if (Date.now() - start >= timeout) reject(new Error(`Timeout for ${selector}`));
      else setTimeout(check, RETRY_DELAY_MS);
    };
    check();
  });
}

function ClickSend(): void {
  const buttons = document.querySelectorAll(SEND_SEL);
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i] as HTMLElement;
    if (btn.offsetWidth || btn.offsetHeight || btn.getClientRects().length) {
      btn.click();
      return;
    }
  }
}

function DisableSearch(): void {
  // ChatGPT no tiene toggle de búsqueda en la UI principal
}

function EnableDeepThink(): void {
  // ChatGPT no tiene toggle de DeepThink
}

/** Busca URLs de imagen (DALL-E) en el DOM actual. */
function FindImageUrls(): string[] {
  const urls: string[] = [];
  // Buscar en img tags con src de dalle o openai
  const imgs = document.querySelectorAll('img[src]');
  for (let i = 0; i < imgs.length; i++) {
    const src = (imgs[i] as HTMLImageElement).src;
    if (src && (src.includes('dalle') || src.includes('openai') || src.includes('oaidata'))) {
      if (!urls.includes(src)) urls.push(src);
    }
  }
  // Buscar en enlaces
  const links = document.querySelectorAll('a[href]');
  for (let i = 0; i < links.length; i++) {
    const href = (links[i] as HTMLAnchorElement).href;
    if (href && (href.includes('dalle') || href.includes('openai') || href.includes('oaidata'))) {
      if (!urls.includes(href)) urls.push(href);
    }
  }
  return urls;
}

/** Espera a que aparezca una URL de imagen generada por DALL-E. */
async function WaitForImageUrl(ipc: IpcRenderer): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < IMAGE_URL_POLL_MAX) {
    const urls = FindImageUrls();
    if (urls.length > 0) {
      ipc.send('bridge:image-ready', urls[0]);
      return;
    }
    await Sleep(IMAGE_URL_POLL_MS);
  }
  ipc.send('bridge:image-timeout', 'No se detectó URL de imagen DALL-E');
}

export async function SendPrompt(prompt: string, ipc: IpcRenderer): Promise<void> {
  if (busy) {
    const hash = prompt.slice(0, 100);
    if (hash === lastHash) return;
  }
  busy = true;
  lastHash = prompt.slice(0, 100);

  try {
    const input = await WaitFor(INPUT_SEL) as HTMLElement;

    DisableSearch();
    EnableDeepThink();

    input.focus();
    if (input.tagName === 'TEXTAREA') {
      (input as HTMLTextAreaElement).value = prompt;
    } else {
      input.textContent = prompt;
      input.innerHTML = prompt;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await Sleep(SEND_DELAY_MS);

    ClickSend();
    busy = false;
  } catch (err) {
    ipc.send('bridge:error', (err as Error).message);
    busy = false;
  }
}

export async function SendImagePrompt(prompt: string, ipc: IpcRenderer): Promise<void> {
  if (busy) {
    const hash = prompt.slice(0, 100);
    if (hash === lastHash) return;
  }
  busy = true;
  lastHash = prompt.slice(0, 100);

  try {
    const input = await WaitFor(INPUT_SEL) as HTMLElement;

    DisableSearch();
    EnableDeepThink();

    input.focus();
    if (input.tagName === 'TEXTAREA') {
      (input as HTMLTextAreaElement).value = prompt;
    } else {
      input.textContent = prompt;
      input.innerHTML = prompt;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await Sleep(SEND_DELAY_MS);

    ClickSend();

    // Esperar a que DALL-E genere la imagen y detectar URL
    await WaitForImageUrl(ipc);

    busy = false;
  } catch (err) {
    ipc.send('bridge:error', (err as Error).message);
    busy = false;
  }
}

export async function WaitForReady(ipc: IpcRenderer): Promise<void> {
  const waitAndSignal = async (timeout: number) => {
    try {
      await WaitFor(INPUT_SEL, timeout);
      EnableDeepThink();
      console.log('[preload] ChatGPT UI ready');
      ipc.send('bridge:ready');
      return true;
    } catch {
      return false;
    }
  };

  const ok = await waitAndSignal(15000);
  if (!ok) {
    console.log('[preload] UI not found, retrying...');
    await Sleep(5000);
    const ok2 = await waitAndSignal(15000);
    if (!ok2) {
      ipc.send('bridge:error', 'ChatGPT UI not detected');
    }
  }
}
