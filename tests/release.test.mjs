import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repositoryPath, validateRelease } from '../scripts/validate-release.mjs';

test('release refuses the upstream template even when SDK URL validation would pass', () => {
  for (const url of ['https://github.com/remnoteio/remnote-plugin-template-react', 'https://github.com/remnoteio/remnote-plugin-template.git']) assert.throws(() => repositoryPath({ repoUrl: url }), /template/);
  assert.equal(repositoryPath({ repoUrl: 'https://github.com/tminhvan2/remnote-deepseek-tutor' }), 'tminhvan2/remnote-deepseek-tutor');
  assert.throws(() => repositoryPath({ repoUrl: 'https://example.com/tminhvan2/tutor' }));
});

test('release requires an existing public repository matching the manifest', async () => {
  const manifest = { repoUrl: 'https://github.com/tminhvan2/remnote-deepseek-tutor' };
  await assert.rejects(validateRelease(manifest, async () => new Response('', { status: 404 })), /404/);
  await assert.rejects(validateRelease(manifest, async () => Response.json({ private: true, full_name: 'tminhvan2/remnote-deepseek-tutor' })), /public/);
  await validateRelease(manifest, async () => Response.json({ private: false, full_name: 'tminhvan2/remnote-deepseek-tutor' }));
});
