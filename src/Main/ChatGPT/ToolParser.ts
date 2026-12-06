import { ParsedContent, ParsedToolCall } from '../../Shared/Types';
import { TOOL_NAMES } from '../App/Constants';

function BuildArgs(name: string, content: string): Record<string, string> {
  const trimmed = content.trim();
  if (trimmed[0] === '{') {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch (_) { }
  }
  const lines = content.split('\n');
  const first = lines[0].trim();
  const rest = lines.slice(1).join('\n');
  switch (name) {
    case 'bash': case 'shell': case 'sh': case 'run':
      return { command: trimmed, description: 'Run command' };
    case 'read':
      return { filePath: first };
    case 'write':
      return { filePath: first, content: rest };
    case 'edit': case 'multiedit': case 'apply_patch': case 'patch':
      return { filePath: first, content: trimmed };
    case 'grep':
      return { pattern: first };
    case 'glob':
      return { pattern: first };
    case 'list': case 'ls':
      return { path: first || '.' };
    case 'webfetch': case 'web_fetch': case 'fetch':
      return { url: first };
    case 'websearch': case 'web_search':
      return { query: trimmed };
    default:
      return { input: trimmed };
  }
}

export function IsToolName(name: string, allowedSet: Set<string> | null): boolean {
  if (allowedSet && allowedSet.size > 0) return allowedSet.has(name);
  return name in TOOL_NAMES;
}

export function ParseToolCalls(text: string, allowedSet: Set<string> | null): ParsedContent {
  const toolCalls: ParsedToolCall[] = [];
  let id = 0;
  const re = /<(\w+)>([\s\S]*?)<\/\1>/g;
  const matched: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const tagName = m[1].toLowerCase();
    const innerText = m[2].trim();
    let fnName: string;
    let fnArgs: Record<string, string>;
    let callId: string;

    if (tagName === 'tool_call') {
      const parsed = JSON.parse(innerText);
      fnName = (parsed.type || parsed.name || '').toLowerCase();
      if (!fnName || !IsToolName(fnName, allowedSet)) continue;
      callId = parsed.id || `call_${Date.now()}_${id}`;
      if (parsed.arguments && typeof parsed.arguments === 'object' && !Array.isArray(parsed.arguments)) {
        fnArgs = { ...parsed.arguments };
      } else {
        fnArgs = { ...parsed };
        delete fnArgs.type;
        delete fnArgs.name;
        delete fnArgs.id;
        delete fnArgs.arguments;
      }
    } else {
      if (!IsToolName(tagName, allowedSet)) continue;
      fnName = tagName;
      callId = `call_${Date.now()}_${id}`;
      fnArgs = BuildArgs(tagName, innerText);
    }

    toolCalls.push({
      index: id,
      id: callId,
      type: 'function',
      function: { name: fnName, arguments: JSON.stringify(fnArgs) },
    });
    matched.push(m[0]);
    id++;
  }
  let cleaned = text;
  for (const match of matched) {
    cleaned = cleaned.split(match).join('');
  }
  cleaned = cleaned.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return { toolCalls, content: cleaned };
}
