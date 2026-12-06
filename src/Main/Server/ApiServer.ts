import * as express from 'express';
import { StreamSink } from '../../Shared/Types';
import { PORT } from '../App/Constants';
import { State } from '../App/State';
import { EnqueueRequest } from './RequestQueue';

export function StartServer(): void {
  const app = express.default();
  app.use(express.json({ limit: '10mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: State.chatgptReady ? 'ready' : 'loading', queue: State.requestQueue.length });
  });

  app.get('/v1/quota', (_req, res) => {
    res.json({
      service: 'chatgpt',
      status: State.chatgptReady ? 'ready' : 'loading',
      queue: State.requestQueue.length,
      reset_every_hours: 5,
      quota_remaining_hours: Math.max(0, 5 - Math.floor((Date.now() - (State.lastQuotaReset || Date.now())) / 3600000)),
    });
  });

  app.get('/v1/models', (_req, res) => {
    res.json({
      object: 'list',
      data: [{ id: 'gpt-4o', object: 'model', created: 1700000000, owned_by: 'openai' }],
    });
  });

  app.post('/v1/chat/completions', (req, res) => {
    if (!req.body.messages) return res.status(400).json({ error: 'messages required' });
    if (!State.chatgptReady) return res.status(503).json({ error: 'not ready' });

    const rid = ++State.requestIdSeq;
    const tools = req.body.tools || null;

    if (req.body.stream) {
      EnqueueRequest({ id: rid, messages: req.body.messages, tools, res });
    } else {
      const chunks: string[] = [];
      let toolCalls: unknown[] | null = null;
      let finishReason = 'stop';

      const fakeRes: StreamSink = {
        setHeader: () => { },
        flushHeaders: () => { },
        write: (data: string) => {
          if (data.startsWith('data: ') && data !== 'data: [DONE]\n\n') {
            try {
              const j = JSON.parse(data.slice(6));
              const choice = j && j.choices && j.choices[0];
              const delta = choice && choice.delta;
              if (delta && delta.content) chunks.push(delta.content);
              if (delta && delta.tool_calls) toolCalls = delta.tool_calls;
              if (choice && choice.finish_reason) finishReason = choice.finish_reason;
            } catch (_) { }
          }
        },
        end: () => {
          const message: Record<string, unknown> = { role: 'assistant', content: chunks.join('') };
          if (toolCalls && toolCalls.length) message.tool_calls = toolCalls;
          res.json({
            id: `c-${Date.now()}`,
            object: 'chat.completion',
            created: Math.floor(Date.now() / 1000),
            model: 'gpt-4o',
            choices: [{ index: 0, message, finish_reason: finishReason }],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          });
        },
      };

      EnqueueRequest({ id: rid, messages: req.body.messages, tools, res: fakeRes });
    }
  });

  app.post('/v1/images/generations', (req, res) => {
    if (!req.body.prompt) return res.status(400).json({ error: 'prompt required' });
    if (!State.chatgptReady) return res.status(503).json({ error: 'not ready' });

    const size = req.body.size || '1024x1024';
    const quality = req.body.quality || 'standard';
    const n = req.body.n || 1;

    const rid = ++State.requestIdSeq;

    if (req.body.stream) {
      // Streaming no soportado para imágenes por ahora
      return res.status(400).json({ error: 'stream not supported for images' });
    }

    const chunks: string[] = [];
    let imageUrl: string | null = null;

    const fakeRes: StreamSink = {
      setHeader: () => { },
      flushHeaders: () => { },
      write: (data: string) => {
        if (data.startsWith('data: ') && data !== 'data: [DONE]\n\n') {
          try {
            const j = JSON.parse(data.slice(6));
            const choice = j && j.choices && j.choices[0];
            const delta = choice && choice.delta;
            if (delta && delta.content) chunks.push(delta.content);
            // Buscar URL de imagen en el contenido
            const urlMatch = (delta && delta.content ? delta.content : '').match(/https?:\/\/[^\s"']+/);
            if (urlMatch) imageUrl = urlMatch[0];
          } catch (_) { }
        }
      },
      end: () => {
        res.json({
          created: Math.floor(Date.now() / 1000),
          data: Array.from({ length: n }, (_, i) => ({
            url: imageUrl || chunks.join('') || '',
            revised_prompt: req.body.prompt,
            size,
          })),
        });
      },
    };

    EnqueueRequest({
      id: rid,
      messages: [{ role: 'user', content: `Genera una imagen: ${req.body.prompt}` }],
      tools: null,
      res: fakeRes,
      type: 'image',
    });
  });

  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`[chatgpt-bridge] http://127.0.0.1:${PORT}`);
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`[chatgpt-bridge] API server error: ${err.code || err.message}`);
    if (err.code === 'EADDRINUSE') {
      console.error(`[chatgpt-bridge] Port ${PORT} already in use. Close the other chatgpt-bridge instance or change PORT.`);
    }
  });
}
