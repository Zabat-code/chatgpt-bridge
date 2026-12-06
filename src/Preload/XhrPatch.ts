import { IpcRenderer } from 'electron';

interface DeepSeekFragment {
  id?: number | string;
  type: string;
  content?: string;
}

interface ChatGPTDeltaPayload {
  choices?: Array<{
    delta?: { content?: string; role?: string; reasoning_content?: string };
    finish_reason?: string | null;
  }>;
}

interface ChatGPTAppendPayload {
  p: string;
  o: 'APPEND';
  v: DeepSeekFragment[];
}

interface ChatGPTResponseNested {
  response?: {
    fragments?: DeepSeekFragment[];
    has_pending_fragment?: boolean;
  };
}

interface ChatGPTResponsePayload {
  v: ChatGPTResponseNested;
}

interface ChatGPTBatchOp {
  o: string;
  p: string;
  v?: DeepSeekFragment[] | ChatGPTBatchOp[];
}

type ChatGPTSSEPayload =
  | ChatGPTDeltaPayload
  | ChatGPTAppendPayload
  | { v: string }
  | ChatGPTResponsePayload
  | { v: ChatGPTBatchOp[] };

export function InstallXhrPatch(ipc: IpcRenderer): void {
  const OrigXHR = (window as unknown as Record<string, unknown>).XMLHttpRequest as typeof XMLHttpRequest;

  (window as unknown as Record<string, unknown>).XMLHttpRequest = function PatchedXHR(): XMLHttpRequest {
    const xhr = new OrigXHR();
    let isChat = false;
    let lastOffset = 0;
    let lineBuf = '';
    let activeFragmentType: 'THINK' | 'RESPONSE' = 'RESPONSE';
    let currentEvent = '';
    let listenerAdded = false;

    const fragmentState = new Map<string, { type: 'THINK' | 'RESPONSE'; content: string }>();
    let lastFragmentKey: string | null = null;

    const origOpen = xhr.open.bind(xhr);
    const origSend = xhr.send.bind(xhr);

    const fragmentKey = (frag: DeepSeekFragment, index: number): string => {
      const id = (frag as { id?: unknown }).id;
      return id === undefined || id === null ? `idx-${index}` : String(id);
    };

    const fragmentType = (frag: DeepSeekFragment): 'THINK' | 'RESPONSE' => {
      if (frag.type === 'THINK' || frag.type === 'THINKING') return 'THINK';
      if (frag.type === 'RESPONSE') return 'RESPONSE';
      return activeFragmentType;
    };

    const processSnapshot = (frags: DeepSeekFragment[]): { thinking: string; content: string } => {
      let thinking = '';
      let content = '';
      frags.forEach((frag, index) => {
        if (!frag || typeof frag !== 'object') return;
        const type = fragmentType(frag);
        const key = fragmentKey(frag, index);
        const full = typeof frag.content === 'string' ? frag.content : '';
        const prev = fragmentState.get(key);
        let delta = full;
        if (prev) {
          if (full.startsWith(prev.content)) {
            delta = full.slice(prev.content.length);
          } else if (prev.content.startsWith(full)) {
            delta = '';
          } else {
            let i = 0;
            const max = Math.min(full.length, prev.content.length);
            while (i < max && full[i] === prev.content[i]) i++;
            delta = full.slice(i);
          }
        }
        fragmentState.set(key, { type, content: full });
        lastFragmentKey = key;
        activeFragmentType = type;
        if (!delta) return;
        if (type === 'THINK') thinking += delta;
        else content += delta;
      });
      return { thinking, content };
    };

    const appendDelta = (text: string, forced?: 'THINK' | 'RESPONSE'): { thinking: string; content: string } => {
      const type = forced ?? activeFragmentType;
      if (lastFragmentKey) {
        const state = fragmentState.get(lastFragmentKey);
        if (state) state.content += text;
      }
      return type === 'THINK' ? { thinking: text, content: '' } : { thinking: '', content: text };
    };

    const emit = (fragments: { thinking: string; content: string }): void => {
      if (fragments.thinking) ipc.send('bridge:thinking', fragments.thinking);
      if (fragments.content) ipc.send('bridge:chunk', fragments.content);
    };

    const processLine = (line: string): void => {
      const t = line.trim();
      if (!t) { currentEvent = ''; return; }
      if (t.startsWith('event: ')) { currentEvent = t.slice(7).trim(); return; }
      if (!t.startsWith('data: ')) return;
      const payload = t.slice(6);
      if (payload.trim() === '[DONE]' || payload.trim() === 'FINISHED' || currentEvent === 'message_stop') return;

      try {
        const parsed = JSON.parse(payload) as ChatGPTSSEPayload;

        const delta = (parsed as ChatGPTDeltaPayload).choices?.[0]?.delta;
        if (delta) {
          if (typeof delta.reasoning_content === 'string') ipc.send('bridge:thinking', delta.reasoning_content);
          if (typeof delta.content === 'string') ipc.send('bridge:chunk', delta.content);
          return;
        }

        if ('p' in parsed && typeof parsed.p === 'string' && parsed.p.includes('fragments')) {
          if (Array.isArray(parsed.v)) {
            emit(processSnapshot(parsed.v as DeepSeekFragment[]));
          } else if (typeof parsed.v === 'string' && parsed.v) {
            emit(appendDelta(parsed.v));
          }
          return;
        }

        if ('v' in parsed && typeof parsed.v === 'string' && parsed.v && parsed.v !== 'FINISHED') {
          const unescaped = parsed.v.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\r/g, '\r');
          emit(appendDelta(unescaped, currentEvent === 'thinking' ? 'THINK' : undefined));
          return;
        }

        if ('v' in parsed && typeof parsed.v === 'object' && parsed.v !== null && !Array.isArray(parsed.v)) {
          const resp = (parsed.v as ChatGPTResponseNested).response;
          if (resp && Array.isArray(resp.fragments)) emit(processSnapshot(resp.fragments));
          return;
        }

        if ('v' in parsed && Array.isArray(parsed.v)) {
          for (const op of parsed.v as ChatGPTBatchOp[]) {
            if (op.p !== 'fragments') continue;
            const nestedOps = op.v as ChatGPTBatchOp[] | undefined;
            if (!nestedOps) continue;
            for (const bop of nestedOps) {
              if (bop.o !== 'APPEND' && bop.o !== 'SET') continue;
              const frags = bop.v as DeepSeekFragment[] | undefined;
              if (Array.isArray(frags)) emit(processSnapshot(frags));
            }
          }
        }
      } catch (_) { /* ignore malformed frames */ }
    };

    xhr.open = function (
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ): void {
      isChat = typeof url === 'string' && (url.includes('/backend-api/conversation') || url.includes('/api/conversation') || url.includes('/v1/messages'));
      return origOpen(method, url, async ?? true, username ?? null, password ?? null);
    };

    xhr.send = function (body?: Document | XMLHttpRequestBodyInit | null): void {
      if (!isChat) { origSend(body); return; }
      if (listenerAdded) {
        console.warn('[xhr-patch] send called again on same xhr, skipping listener re-add');
        origSend(body);
        return;
      }
      listenerAdded = true;
      lastOffset = 0;
      lineBuf = '';
      activeFragmentType = 'RESPONSE';
      currentEvent = '';
      fragmentState.clear();
      lastFragmentKey = null;

      xhr.addEventListener('progress', () => {
        const raw = xhr.responseText || '';
        if (raw.length <= lastOffset) return;
        const chunk = raw.slice(lastOffset);
        lastOffset = raw.length;

        lineBuf += chunk;
        const lines = lineBuf.split('\n');
        lineBuf = lines.pop() ?? '';
        for (const line of lines) processLine(line);
      });

      xhr.addEventListener('load', () => {
        if (lineBuf.trim()) processLine(lineBuf);
        lineBuf = '';
        ipc.send('bridge:done');
      });

      xhr.addEventListener('error', () => {
        ipc.send('bridge:done');
      });

      origSend(body);
    };

    return xhr;
  };

  const PatchedXHR = (window as unknown as Record<string, unknown>).XMLHttpRequest as Record<string, unknown>;
  PatchedXHR.prototype = OrigXHR.prototype;
  PatchedXHR.UNSENT = OrigXHR.UNSENT;
  PatchedXHR.OPENED = OrigXHR.OPENED;
  PatchedXHR.HEADERS_RECEIVED = OrigXHR.HEADERS_RECEIVED;
  PatchedXHR.LOADING = OrigXHR.LOADING;
  PatchedXHR.DONE = OrigXHR.DONE;

  console.log('[preload] XHR patch installed');
}
