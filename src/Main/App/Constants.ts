/** TCP port the Express server listens on. */
export const PORT = 11437;

/** ChatGPT web UI base URL. */
export const CHATGPT_URL = 'https://chatgpt.com/';

/** Maximum byte size of a tool result before it gets truncated. */
export const MAX_TOOL_RESULT_BYTES = 130 * 1024;

export const TOOL_NAMES: Record<string, number> = {
  bash: 1, shell: 1, sh: 1, run: 1,
  read: 1, write: 1, edit: 1, multiedit: 1, apply_patch: 1, patch: 1,
  grep: 1, glob: 1, list: 1, ls: 1,
  web_search: 1, websearch: 1, web_fetch: 1, webfetch: 1, fetch: 1,
  task: 1, todo: 1, todowrite: 1, todoread: 1, question: 1, skill: 1, lsp: 1,
  tool_call: 1,
};
