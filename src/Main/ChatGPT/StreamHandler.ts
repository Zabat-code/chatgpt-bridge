import { ParsedContent } from '../../Shared/Types';
import { ParseToolCalls } from './ToolParser';
import { State } from '../App/State';
import { ProcessQueue } from '../Server/RequestQueue';
import { ipcMain } from 'electron';

function WriteChunk(obj: Record<string, unknown>): void {
  if (!State.currentStreamRes) return;
  try { State.currentStreamRes.write(`data: ${JSON.stringify(obj)}\n\n`); } catch (_) { }
}

function EmitContent(text: string): void {
  if (!text || !State.currentStreamRes) return;
  State.emittedContent += text;
  const delta: Record<string, unknown> = State.firstDelta
    ? { role: 'assistant', content: text }
    : { content: text };
  State.firstDelta = false;
  WriteChunk({
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'gpt-4o',
    choices: [{ index: 0, delta, finish_reason: null }],
  });
}

export function EmitThinking(text: string): void {
  if (!text || !State.currentStreamRes) return;
  const delta: Record<string, unknown> = State.firstDelta
    ? { role: 'assistant', reasoning_content: text }
    : { reasoning_content: text };
  State.firstDelta = false;
  WriteChunk({
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'gpt-4o',
    choices: [{ index: 0, delta, finish_reason: null }],
  });
}

export function FlushStream(): void {
  if (!State.currentStreamRes || State.streamDone) return;
  if (State.streamBuffer.length === 0) return;
  let emit = State.streamBuffer;
  const tagStart = /<[a-zA-Z_]/.exec(emit);
  if (tagStart) emit = emit.slice(0, tagStart.index);
  if (emit.length === 0) return;
  State.streamBuffer = State.streamBuffer.slice(emit.length);
  EmitContent(emit);
}

export function FinishStream(error?: string): void {
  if (!State.currentStreamRes || State.streamDone) return;

  // Si es petición de imagen, esperar a que DALL-E genere la URL antes de finalizar
  if (State.pendingRequest?.type === 'image' && !State.imageReady && !State.imageError) {
    return; // Dejar que el polling de RequestQueue maneje el final
  }

  State.streamDone = true;
  State.responseInProgress = false;
  if (State.streamTimer) { clearInterval(State.streamTimer); State.streamTimer = null; }
  let finishBranch = 'stop';

  if (error) {
    EmitContent(`\n[Error: ${error}]`);
    WriteChunk({
      id: 'e', object: 'chat.completion.chunk', created: 0, model: 'gpt-4o',
      choices: [{ index: 0, delta: {}, finish_reason: 'error' }],
    });
    try { State.currentStreamRes.write('data: [DONE]\n\n'); State.currentStreamRes.end(); } catch (_) { }
    State.currentStreamRes = null;
    State.pendingRequest = null;
    setTimeout(() => ProcessQueue(), 500);
    return;
  }

  let parsed: ParsedContent = ParseToolCalls(State.fullResponseText, State.currentAllowedTools);

  if (parsed.toolCalls.length === 0) {
    const bare = parsed.content.trim();
    if (bare && !bare.includes('\n') && /^[a-z][a-z0-9_-]*(\s+-\S+|\s+[~\/.\\w])/.test(bare)) {
      parsed = {
        toolCalls: [{
          index: 0,
          id: `call_${Date.now()}_0`,
          type: 'function',
          function: { name: 'bash', arguments: JSON.stringify({ command: bare, description: 'Run command' }) },
        }],
        content: '',
      };
    }
  }

  if (parsed.toolCalls.length > 0) {
    let remaining = '';
    const pc = parsed.content;
    const ec = State.emittedContent.trim();
    if (ec && pc.indexOf(ec) === 0) remaining = pc.slice(ec.length);
    if (remaining.trim()) EmitContent(remaining);

    const tcDelta: Record<string, unknown> = { tool_calls: parsed.toolCalls };
    if (State.firstDelta) { tcDelta.role = 'assistant'; State.firstDelta = false; }
    WriteChunk({
      id: `tc-${Date.now()}`, object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000), model: 'gpt-4o',
      choices: [{ index: 0, delta: tcDelta, finish_reason: 'tool_calls' }],
    });
    finishBranch = 'tool_calls';
    console.log(`[chatgpt-bridge] emitted ${parsed.toolCalls.length} tool call(s)`);
  } else {
    if (State.streamBuffer.length > 0) { EmitContent(State.streamBuffer); State.streamBuffer = ''; }
    const stopDelta: Record<string, unknown> = {};
    if (State.firstDelta) { stopDelta.role = 'assistant'; State.firstDelta = false; }
    WriteChunk({
      id: `chatcmpl-${Date.now()}`, object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000), model: 'gpt-4o',
      choices: [{ index: 0, delta: stopDelta, finish_reason: 'stop' }],
    });
  }

  console.log(`[chatgpt-bridge] finish=${finishBranch} fullLen=${State.fullResponseText.length} fullTail=${JSON.stringify(State.fullResponseText.slice(-60))} emittedLen=${State.emittedContent.length} emittedTail=${JSON.stringify(State.emittedContent.slice(-60))}`);

  // Si es petición de imagen con URL lista, emitir la URL antes de [DONE]
  if (State.pendingRequest?.type === 'image' && State.imageUrl) {
    WriteChunk({
      id: `img-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: 'gpt-4o',
      choices: [{ index: 0, delta: { content: `\n![Imagen generada](${State.imageUrl})\n` }, finish_reason: null }],
    });
  }

  try { State.currentStreamRes.write('data: [DONE]\n\n'); State.currentStreamRes.end(); } catch (_) { }
  State.currentStreamRes = null;
  State.pendingRequest = null;
  // Resetear estado de imagen
  State.imageUrl = null;
  State.imageReady = false;
  State.imageError = null;
  setTimeout(() => ProcessQueue(), 500);
}

// --- Handlers de IPC para generación de imágenes (DALL-E) ---

ipcMain.on('bridge:image-url', (_e, url: string) => {
  if (!State.currentStreamRes) return;
  State.imageUrl = url;
  // Señalizar que la imagen está lista para que FinishStream la use
  State.imageReady = true;
});

ipcMain.on('bridge:image-error', (_e, msg: string) => {
  if (!State.currentStreamRes) return;
  State.imageError = msg;
  State.imageReady = true;
});
