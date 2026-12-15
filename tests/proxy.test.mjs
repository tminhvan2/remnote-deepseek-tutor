import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy, validateRequest, validOrigin } from '../proxy/server.mjs';
const token = 'test-capability-token-with-32-characters';
async function withServer(fetchImpl, action) {
  const server = createProxy({ apiKey: 'test-upstream-key', token, fetchImpl });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await action(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
test('CORS only permits RemNote, loopback and explicit origins', () => {
  assert.equal(validOrigin('https://www.remnote.com'), true);
  assert.equal(validOrigin('http://localhost:8081'), true);
  assert.equal(validOrigin('https://remnote.com.evil.example'), false);
  assert.equal(validOrigin('null'), false);
  assert.equal(validOrigin('https://evil.example'), false);
});
test('proxy cannot start without a strong token and an API key', () => {
  assert.throws(() => createProxy({ apiKey: '', token }));
  assert.throws(() => createProxy({ apiKey: 'key', token: 'weak' }));
});
test('proxy requires authentication; preflight does not disclose credentials', async () => {
  await withServer(
    () => {
      throw new Error('must not call upstream');
    },
    async (url) => {
      assert.equal((await fetch(url + '/health')).status, 401);
      const preflight = await fetch(url + '/chat/completions', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://www.remnote.com',
          'Access-Control-Request-Private-Network': 'true',
        },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('Access-Control-Allow-Private-Network'), 'true');
      assert.equal(
        (await fetch(url + '/health', { headers: { Authorization: `Bearer ${token}` } })).status,
        200
      );
    }
  );
});
test('proxy streams exact bytes and forwards only whitelisted fields to fixed DeepSeek endpoint', async () => {
  const sse = 'data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n';
  await withServer(
    async (url, options) => {
      assert.equal(url, 'https://api.deepseek.com/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-upstream-key');
      const data = JSON.parse(options.body);
      assert.equal(data.url, undefined);
      assert.equal(data.max_tokens, 2400);
      return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } });
    },
    async (url) => {
      const response = await fetch(url + '/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:8081',
        },
        body: JSON.stringify({
          model: 'deepseek-flash',
          messages: [{ role: 'user', content: 'hi' }],
          stream: true,
          max_tokens: 50000,
          url: 'https://evil.example',
        }),
      });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), sse);
    }
  );
});
test('provider errors are sanitized and malicious origins are denied', async () => {
  await withServer(
    async () => new Response('secret provider debug payload', { status: 401 }),
    async (url) => {
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      assert.equal(
        (await fetch(url + '/health', { headers: { ...headers, Origin: 'https://evil.example' } }))
          .status,
        403
      );
      const response = await fetch(url + '/chat/completions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: 'deepseek-flash',
          messages: [{ role: 'user', content: 'hello' }],
        }),
      });
      assert.equal(response.status, 401);
      assert.doesNotMatch(await response.text(), /secret provider/);
    }
  );
});
test('request validation limits context, roles and model and disallows arbitrary tools', () => {
  assert.throws(() => validateRequest({ model: 'other', messages: [] }));
  assert.throws(() =>
    validateRequest({ model: 'deepseek-flash', messages: [{ role: 'tool', content: 'x' }] })
  );
  assert.throws(() =>
    validateRequest({
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'x'.repeat(60001) }],
    })
  );
  assert.equal(
    validateRequest({
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'hi' }],
      tools: ['shell'],
    }).tools,
    undefined
  );
});
