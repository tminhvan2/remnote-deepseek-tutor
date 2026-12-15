const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
require.extensions['.ts'] = (module, file) =>
  module._compile(
    require('esbuild').transformSync(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' })
      .code,
    file
  );
const originalLoad = Module._load;
Module._load = function (id, ...args) {
  if (id === '@remnote/plugin-sdk') return { SetRemType: { DESCRIPTOR: 2 } };
  return originalLoad.call(this, id, ...args);
};
const { createConfirmedCards } = require('../src/tutor/bridge.ts');
Module._load = originalLoad;
const { newSession } = require('../src/tutor/types.ts');
test('confirmed creation retries incomplete SDK writes without duplicating Rems', async () => {
  let created = 0;
  let fail = true;
  let saved;
  const rems = { doc: {} };
  const plugin = {
    rem: {
      findOne: async (id) => rems[id],
      createRem: async () => {
        const id = `new-${++created}`;
        const rem = {
          _id: id,
          setText: async (text) => {
            rem.text = text;
          },
          setBackText: async (text) => {
            if (fail && id === 'new-2') {
              fail = false;
              throw new Error('temporary SDK failure');
            }
            rem.back = text;
          },
          setParent: async (parent) => {
            rem.parent = parent;
          },
          setType: async (type) => {
            rem.type = type;
          },
          setEnablePractice: async (value) => {
            rem.practice = value;
          },
        };
        return (rems[id] = rem);
      },
    },
  };
  const session = {
    ...newSession(),
    drafts: [{ id: 'a', front: 'Q?', back: 'A', selected: true }],
  };
  const save = async (value) => {
    saved = JSON.parse(JSON.stringify(value));
  };
  await assert.rejects(
    createConfirmedCards(plugin, { documentId: 'doc' }, session, save),
    /không tạo trùng/
  );
  assert.equal(created, 2);
  assert.equal(saved.drafts[0].createdId, 'new-2');
  const result = await createConfirmedCards(plugin, { documentId: 'doc' }, saved, save);
  assert.equal(created, 2);
  assert.equal(result.drafts[0].error, 'created');
  assert.equal(rems['new-2'].parent, 'new-1');
  assert.equal(rems['new-2'].practice, true);
  assert.deepEqual(rems['new-2'].back, ['A']);
});
test('only explicitly selected drafts can be created', async () => {
  let created = 0;
  const plugin = {
    rem: {
      findOne: async () => ({ setText: async () => {}, setParent: async () => {} }),
      createRem: async () => {
        created++;
        return { _id: 'folder' };
      },
    },
  };
  const session = {
    ...newSession(),
    containerId: 'existing-folder',
    drafts: [{ id: 'x', front: 'Q', back: 'A', selected: false }],
  };
  await createConfirmedCards(plugin, { documentId: 'doc' }, session, async () => {});
  assert.equal(created, 0);
});
