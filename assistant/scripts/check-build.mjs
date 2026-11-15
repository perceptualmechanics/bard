// Fails the build if the production bundle holds anything it must not:
// something shaped like an Anthropic API key (the key belongs only in the
// Worker's secret), or demo mode's scripted replies (the demo build swaps
// them in; the real one must never carry them).
//
// With --demo, it checks a deliberate demo build instead: still no key, and
// demo mode must be there, so a demo deploy can't ship the real build by
// mistake, or the other way round.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// The marker is read from the demo source, so the check and the demo can't
// disagree about what it is.
const repliesSource = await readFile(new URL('../src/app/demo/replies.ts', import.meta.url), 'utf8');
const demoMarker = repliesSource.match(/DEMO_BUILD_MARKER = '([^']+)'/)?.[1];
if (!demoMarker) {
  console.error('check-build: DEMO_BUILD_MARKER not found in src/app/demo/replies.ts.');
  process.exit(2);
}

const [root, mode] = process.argv.slice(2);
if (!root || (mode !== undefined && mode !== '--demo')) {
  console.error('usage: check-build.mjs <build directory> [--demo]');
  process.exit(2);
}
const demo = mode === '--demo';

// Anthropic keys look like sk-ant-<kind>NN-<long token>. Requiring the long
// token keeps prose that merely mentions "sk-ant-" from tripping it.
const hasKey = text => /sk-ant-[a-z]+\d*-[A-Za-z0-9_-]{20,}/.test(text);
const hasDemo = text => text.includes(demoMarker);

const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name));

if (files.length === 0) {
  console.error(`check-build: no files under ${root}; nothing was checked.`);
  process.exit(1);
}

const problems = [];
let demoFound = false;
for (const file of files) {
  const text = await readFile(file, 'utf8');
  if (hasKey(text)) problems.push(`an API key in ${file}`);
  if (hasDemo(text)) {
    demoFound = true;
    if (!demo) problems.push(`demo mode in ${file}`);
  }
}
if (demo && !demoFound) problems.push('no demo mode: this is not the demo build');

if (problems.length) {
  console.error(`check-build: the build is not what it should be:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-build: ${files.length} files, no API key, ${demo ? 'demo mode as intended' : 'no demo mode'}.`);
