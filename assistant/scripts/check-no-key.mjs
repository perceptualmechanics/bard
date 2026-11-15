// Fails the build if anything shaped like an Anthropic API key is in the
// built app. The key belongs only in the Worker's secret; this is the gate
// that proves the bundle never picked one up.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Anthropic keys look like sk-ant-<kind>NN-<long token>. Requiring the long
// token keeps prose that merely mentions "sk-ant-" from tripping it.
const KEY_PATTERN = /sk-ant-[a-z]+\d*-[A-Za-z0-9_-]{20,}/;

const root = process.argv[2];
if (!root) {
  console.error('usage: check-no-key.mjs <build directory>');
  process.exit(2);
}

const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name));

if (files.length === 0) {
  console.error(`check-no-key: no files under ${root}; nothing was checked.`);
  process.exit(1);
}

const leaks = [];
for (const file of files) {
  if ((await readFile(file, 'utf8')).match(KEY_PATTERN)) leaks.push(file);
}

if (leaks.length) {
  console.error(`check-no-key: something shaped like an API key is in:\n  ${leaks.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-no-key: ${files.length} files, no API key.`);
