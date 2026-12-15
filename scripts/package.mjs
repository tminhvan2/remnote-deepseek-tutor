import bestzip from 'bestzip';
import { readdirSync } from 'node:fs';
import path from 'node:path';
const target = path.resolve('dist');
if (path.basename(target) !== 'dist') throw new Error('Invalid build target');
await bestzip({
  cwd: target,
  source: readdirSync(target),
  destination: path.resolve('PluginZip.zip'),
});
console.log('Created PluginZip.zip');
