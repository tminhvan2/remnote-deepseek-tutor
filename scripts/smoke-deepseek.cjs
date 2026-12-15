// Optional live test: sends only original, non-private practice notes to DeepSeek.
const fs = require('node:fs');
const assert = require('node:assert/strict');
require.extensions['.ts'] = (module, file) =>
  module._compile(
    require('esbuild').transformSync(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' })
      .code,
    file
  );
(async () => {
  const { loadEnv, createProxy } = await import('../proxy/server.mjs');
  const { DEFAULT_SETTINGS, newSession } = require('../src/tutor/types.ts');
  const { completion } = require('../src/tutor/api.ts');
  const { grade, cardSuggestions, systemPrompt } = require('../src/tutor/learning.ts');
  loadEnv();
  const server = createProxy({
    apiKey: process.env.DEEPSEEK_API_KEY,
    token: process.env.TUTOR_PROXY_TOKEN,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const settings = { ...DEFAULT_SETTINGS, proxyUrl: `http://127.0.0.1:${server.address().port}` };
  const token = process.env.TUTOR_PROXY_TOKEN;
  const context = {
    documentId: 'live-smoke',
    title: 'Original practice note',
    text: 'abandon: to leave behind or give up. Original example: They abandoned the unsafe route.',
    words: ['abandon'],
    lines: [],
  };
  const session = { ...newSession(), word: 'abandon', question: 'What does abandon mean?' };
  const results = [];
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 120000);
  try {
    for (const action of ['start', 'check', 'cards']) {
      let chunks = 0;
      const messages = [
        { role: 'system', content: systemPrompt(context, session, settings, action) },
        {
          role: 'user',
          content:
            action === 'start'
              ? 'Ask one short vocabulary question.'
              : action === 'check'
                ? 'My answer: abandon means to leave something behind or give it up.'
                : 'Suggest 3 short original flashcards for abandon, as JSON.',
        },
      ];
      const response = await completion(
        settings,
        token,
        messages,
        action !== 'start',
        abort.signal,
        () => {
          chunks++;
        }
      );
      if (action === 'check') assert.ok(grade(response.text).score >= 0.8);
      if (action === 'cards') assert.ok(cardSuggestions(response.text).length > 0);
      results.push({
        action,
        ok: true,
        model: settings.model,
        inputTokens: response.input,
        outputTokens: response.output,
        streamedUpdates: chunks,
        estimatedUsage: response.estimated,
      });
      console.log(JSON.stringify(results[results.length - 1]));
    }
    fs.mkdirSync('.test-output', { recursive: true });
    fs.writeFileSync(
      '.test-output/live-api.json',
      JSON.stringify({ at: new Date().toISOString(), results }, null, 2)
    );
  } finally {
    clearTimeout(timeout);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error('Live API test failed:', error.message);
  process.exitCode = 1;
});
