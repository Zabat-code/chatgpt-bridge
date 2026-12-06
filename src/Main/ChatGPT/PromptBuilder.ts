import { OpenAiMessage, OpenAiFunctionCall, BuiltPrompt } from '../../Shared/Types';
import { MAX_TOOL_RESULT_BYTES } from '../App/Constants';

function ContentOf(msg: OpenAiMessage): string {
  const c = msg.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    const parts: string[] = [];
    for (const part of c) {
      if (part && typeof part === 'object') parts.push(part.text || '');
      else if (typeof part === 'string') parts.push(part);
    }
    return parts.join('\n');
  }
  return '';
}

export function BuildChatGPTPrompt(messages: OpenAiMessage[]): BuiltPrompt {
  const lastIdx = messages.length - 1;
  const last = messages[lastIdx] || ({} as OpenAiMessage);
  const lastRole = last.role || '';

  let hasAssistant = false;
  let hasTool = false;
  for (const msg of messages) {
    if (msg.role === 'assistant') hasAssistant = true;
    if (msg.role === 'tool') hasTool = true;
  }

  if (lastRole === 'tool') {
    let lastAssistantIdx = -1;
    for (let i = lastIdx; i >= 0; i--) {
      if (messages[i].role === 'assistant') { lastAssistantIdx = i; break; }
    }
    const callInfo: Record<string, OpenAiFunctionCall> = {};
    if (lastAssistantIdx >= 0 && Array.isArray(messages[lastAssistantIdx].tool_calls)) {
      for (const tcall of messages[lastAssistantIdx].tool_calls!) {
        callInfo[tcall.id] = tcall.function;
      }
    }
    const parts = ['The tool(s) you just requested have been executed. Here is the output:'];
    for (let c = lastAssistantIdx + 1; c <= lastIdx; c++) {
      if (messages[c].role !== 'tool') continue;
      const fn = callInfo[messages[c].tool_call_id!];
      let label: string;
      if (fn) label = `${fn.name || 'tool'}(${fn.arguments || ''})`;
      else label = messages[c].name || messages[c].tool_call_id || 'tool';
      let res = ContentOf(messages[c]) || '(no output)';
      const resBytes = Buffer.byteLength(res, 'utf8');
      if (resBytes > MAX_TOOL_RESULT_BYTES) {
        res = `Tool result too large (${Math.round(resBytes / 1024)} KB, limit ${Math.round(MAX_TOOL_RESULT_BYTES / 1024)} KB), so it was not included. Read it in smaller pieces instead: target a specific file with a line range, use head or tail, grep for a pattern, or list with a limit, then continue. Do not rerun the same broad command.`;
      }
      parts.push(`Result for ${label}:\n${res}`);
    }
    parts.push('Continue now. If you need another tool, reply with its tool tag. If the task is done, answer the user in plain text with no tool tags.');
    return { text: parts.join('\n\n'), kind: 'continuation' };
  }

  if (lastRole === 'user') {
    const userText = ContentOf(last);
    const head: string[] = [];
    for (const msg of messages) {
      if (msg.role !== 'system') continue;
      const sys = ContentOf(msg);
      if (sys && !(sys.includes('title generator') && sys.includes('Generate a title'))) {
        head.push(sys);
      }
    }
    head.push(userText);
    const text = head.filter(p => p).join('\n\n');
    if (!hasAssistant && !hasTool) return { text, kind: 'fresh' };
    return { text, kind: 'turn' };
  }

  for (let j = lastIdx; j >= 0; j--) {
    if (messages[j].role === 'user') return { text: ContentOf(messages[j]), kind: 'fallback' };
  }
  return { text: '', kind: 'empty' };
}

/** Construye un prompt optimizado para generación de imágenes con DALL-E. */
export function BuildChatGPTImagePrompt(messages: OpenAiMessage[]): BuiltPrompt {
  const lastIdx = messages.length - 1;
  const last = messages[lastIdx] || ({} as OpenAiMessage);
  const userText = ContentOf(last) || '';
  if (!userText) return { text: '', kind: 'empty' };
  // Prefijo instructivo para DALL-E: generar una imagen detallada
  const text = `Genera una imagen basada en esta descripción: ${userText}`;
  return { text, kind: 'fresh' };
}
