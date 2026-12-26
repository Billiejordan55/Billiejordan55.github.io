// A stand-in for the Claude API, so the app can be tested without a key. Shapes only; it says nothing about reply quality.
import http from 'node:http';
export function fakeApi({ reply = 'Hey you. [[face_smile]]How was your day?', move = null, facts = { add: [], remove: [] }, status = 200 } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      const body = JSON.parse(b); seen.push({ url: req.url, headers: req.headers, body });
      if (status !== 200) { res.writeHead(status, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); }
      const base = { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
      if (!body.stream) {
        const out = body.output_config.format.schema.properties.steps ? (move ?? { action: 'none', steps: [], repeat: 1, after: 'rest' }) : facts;
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ ...base, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }] }));
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      ev('message_start', { message: { ...base, content: [], stop_reason: null } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (const c of reply.match(/[\s\S]{1,5}/g)) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: c } });
      ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } }); ev('message_stop', {}); res.end();
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() })));
}
