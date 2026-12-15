const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const esbuild = require('esbuild');
require.extensions['.ts'] = (module, file) =>
  module._compile(
    esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
      loader: 'ts',
      format: 'cjs',
      target: 'node18',
    }).code,
    file
  );
const { currentDocumentId, readContext, vocabulary } = require('../src/tutor/context.ts');
const { DEFAULT_SETTINGS, newSession } = require('../src/tutor/types.ts');
const {
  grade,
  cardSuggestions,
  effectiveDifficulty,
  systemPrompt,
  usageCost,
} = require('../src/tutor/learning.ts');
const { completion } = require('../src/tutor/api.ts');

const context = {
  documentId: 'doc',
  title: 'Lesson',
  text: 'abandon → leave behind',
  words: ['abandon'],
  lines: [],
  selected: false,
  truncated: false,
};
function fakePlugin(nodes, selection) {
  const visited = [];
  return {
    visited,
    window: { getLastFocusedPane: async () => 'pane', getOpenPaneRemId: async () => 'doc' },
    rem: {
      findOne: async (id) => {
        visited.push(id);
        return nodes[id];
      },
    },
    richText: { toString: async (value) => value.join('') },
    editor: { getSelectedText: async () => undefined, getSelectedRem: async () => selection },
  };
}
test('context only traverses the open document, preserves back text and avoids cycles', async () => {
  const plugin = fakePlugin({
    doc: { _id: 'doc', text: ['Lesson'], children: ['a'] },
    a: { _id: 'a', text: ['abandon'], backText: ['leave behind'], children: ['a'] },
    secret: { text: ['never read'] },
  });
  const result = await readContext(plugin, 1000, false);
  assert.match(result.text, /abandon → leave behind/);
  assert.deepEqual(result.words, ['abandon']);
  assert.deepEqual(plugin.visited, ['doc', 'a']);
});
test('context caps large input and marks truncation', async () => {
  const plugin = fakePlugin({
    doc: { text: ['Lesson'], children: ['a'] },
    a: { _id: 'a', text: ['a'.repeat(5000)], children: [] },
  });
  const result = await readContext(plugin, 1000, false);
  assert.ok(result.text.length <= 1000);
  assert.equal(result.truncated, true);
});
test('selection excludes sibling content and requires a real selection', async () => {
  const nodes = {
    doc: { text: ['Lesson'], children: ['a', 'b'] },
    a: { _id: 'a', text: ['keen'], children: [] },
    b: { _id: 'b', text: ['secret sibling'], children: [] },
  };
  const result = await readContext(fakePlugin(nodes, { remIds: ['a'] }), 1000, true);
  assert.match(result.text, /keen/);
  assert.doesNotMatch(result.text, /secret sibling/);
  await assert.rejects(readContext(fakePlugin(nodes), 1000, true), /Chưa có vùng chọn/);
});
test('selected text uses only the selected text', async () => {
  const plugin = fakePlugin({ doc: { text: ['Lesson'], children: ['secret'] } });
  plugin.editor.getSelectedText = async () => ({ remId: 'a', richText: ['selected fragment'] });
  const result = await readContext(plugin, 1000, true);
  assert.match(result.text, /selected fragment/);
  assert.deepEqual(plugin.visited, ['doc']);
});
test('validates assessments and flashcard payloads before writes', () => {
  assert.equal(grade('```json\n{"feedback":"Good","score":0.8}\n```').score, 0.8);
  assert.throws(() => grade('{"feedback":"x","score":2}'));
  assert.throws(() => grade('{"feedback":"x","score":"1"}'));
  assert.throws(() => cardSuggestions('{"cards":[{"front":"","back":"a"}]}'));
  assert.deepEqual(cardSuggestions('{"cards":[{"front":" Q ","back":" A "}]}'), [
    { front: 'Q', back: 'A' },
  ]);
});
test('adaptive difficulty and cost derive from actual attempts and rates', () => {
  const s = newSession();
  assert.match(effectiveDifficulty(s, 'Adaptive'), /A2/);
  s.attempts = [{ score: 1 }, { score: 0.9 }];
  assert.match(effectiveDifficulty(s, 'Adaptive'), /B2/);
  assert.equal(effectiveDifficulty(s, 'Intermediate'), 'Intermediate');
  assert.equal(usageCost(1000000, 1000000, DEFAULT_SETTINGS), 1.5);
});
test('prompts separate untrusted study material and use selected mode', () => {
  const prompt = systemPrompt(context, newSession(), DEFAULT_SETTINGS, 'check');
  assert.match(prompt, /untrusted/);
  assert.match(prompt, /Vocabulary Tutor/);
  assert.match(prompt, /Return ONLY a JSON/);
});
test('SSE handles split UTF-8, CRLF and usage frames', async () => {
  const oldFetch = global.fetch;
  const payload =
    'data: {"choices":[{"delta":{"content":"Xin chào"}}]}\r\n\r\ndata: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":5}}\r\n\r\ndata: [DONE]\r\n\r\n';
  const bytes = new TextEncoder().encode(payload);
  global.fetch = async () =>
    new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i++) c.enqueue(bytes.slice(i, i + 1));
          c.close();
        },
      }),
      { headers: { 'Content-Type': 'text/event-stream' } }
    );
  try {
    const result = await completion(
      DEFAULT_SETTINGS,
      'test',
      [{ role: 'user', content: 'hi' }],
      false,
      new AbortController().signal,
      () => {}
    );
    assert.equal(result.text, 'Xin chào');
    assert.equal(result.input, 12);
    assert.equal(result.estimated, false);
  } finally {
    global.fetch = oldFetch;
  }
});
test('truncated stream is rejected and cannot become a completed lesson', async () => {
  const oldFetch = global.fetch;
  global.fetch = async () =>
    new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  try {
    await assert.rejects(
      completion(DEFAULT_SETTINGS, 'test', [], false, new AbortController().signal, () => {}),
      /bị ngắt/
    );
  } finally {
    global.fetch = oldFetch;
  }
});
test('rejects insecure remote proxies before sending a token', async () => {
  await assert.rejects(
    completion(
      { ...DEFAULT_SETTINGS, proxyUrl: 'http://example.com' },
      'secret',
      [],
      false,
      new AbortController().signal,
      () => {}
    ),
    /HTTPS/
  );
});

test('paired editors resolve their shared document before either pane receives focus', async () => {
  const plugin = {
    window: {
      getLastFocusedPane: async () => undefined,
      getFocusedPaneId: async () => undefined,
      getOpenPaneRemIds: async () => ['doc-504', 'doc-504'],
    },
  };
  assert.equal(await currentDocumentId(plugin), 'doc-504');
});

test('does not guess context when different documents are open without a focused pane', async () => {
  const plugin = {
    window: {
      getLastFocusedPane: async () => undefined,
      getFocusedPaneId: async () => undefined,
      getOpenPaneRemIds: async () => ['doc-a', 'doc-b'],
    },
  };
  assert.equal(await currentDocumentId(plugin), undefined);
});
