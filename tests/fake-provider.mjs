// A small OpenAI-compatible server for testing without real keys.
// Run it with: node tests/fake-provider.mjs, then add http://localhost:4141/v1 as a custom endpoint.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function fakeProvider({ delay = 25 } = {}) {
  const requests = [];
  const server = createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', '*, authorization');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.url === '/v1/models') {
      return res.setHeader('content-type', 'application/json').end(JSON.stringify({ data: ['echo-small', 'echo-large', 'thinker', 'slow', 'broken'].map((id) => ({ id })) }));
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return res.writeHead(404).end('Not found');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    requests.push({ body, authorization: req.headers.authorization });
    if (body.model === 'broken') return res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":{"message":"bad key"}}');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, extra = {}) => res.write(`data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: null }], ...extra })}\n\n`);
    const wait = () => new Promise((r) => setTimeout(r, body.model === 'slow' ? Math.max(delay * 3, 50) : delay));
    if (body.model === 'thinker') for (const w of ['Let ', 'me ', 'think.']) { chunk({ reasoning_content: w }); await wait(); }
    const last = body.messages.at(-1).content;
    const text = `**${body.model}** heard: ${typeof last === 'string' ? last : last.map((p) => p.text).join('')}\n\nIt received ${body.messages.length} messages.\n\n\`\`\`python\ndef echo(x):\n    return x  # same\n\`\`\`\n\n![pixel](https://example.com/leak.png)\n`;
    for (const word of text.match(/\S+\s*|\s+/g)) {
      if (res.destroyed) return;
      chunk({ content: word });
      await wait();
    }
    chunk({}, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 42, total_tokens: 47 } });
    res.end('data: [DONE]\n\n');
  });
  return { server, requests };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fakeProvider({ delay: 60 }).server.listen(4141, '127.0.0.1', () => console.log('Fake provider on http://localhost:4141/v1'));
}
