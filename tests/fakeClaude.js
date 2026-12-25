// A tiny stand-in for the Claude API. The real SDK talks to it, so everything except
// the model itself is tested, for free and without internet.
const http = require('node:http');

const goodReview = {
  diagnosis: { evidence: '', reason: 'Names the cause.', score: 3 },
  specificity: { evidence: '', reason: 'Talks about the cart.', score: 2 },
  tradeoffs: { evidence: '', reason: 'One trade-off.', score: 2 },
  consistency: { evidence: '', reason: 'Matches the code.', score: 3 },
  flags: [],
  summary: 'Understood the bug.',
  interview_questions: ['Why a Map?', 'What about rounding?'],
};

async function startFakeClaude() {
  const fake = { requests: [], review: goodReview, stopReason: 'end_turn', status: 200, goodReview };
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    fake.requests.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
    res.writeHead(fake.status, { 'Content-Type': 'application/json' });
    if (fake.status !== 200) return res.end(JSON.stringify({ type: 'error', error: { type: 'fake', message: 'fake error' } }));
    const text = typeof fake.review === 'string' ? fake.review : JSON.stringify(fake.review);
    res.end(JSON.stringify({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'fake-model', stop_reason: fake.stopReason,
      content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 },
    }));
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.ANTHROPIC_API_KEY = 'sk-fake';
  fake.close = () => server.close();
  return fake;
}

module.exports = { startFakeClaude };
