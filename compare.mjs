import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, realpath } from 'node:fs/promises';
import path from 'node:path';

async function inventory(root) {
  const entries = new Map();
  async function visit(directory) {
    for (const item of await readdir(path.join(root, directory), { withFileTypes: true })) {
      const name = path.posix.join(directory, item.name);
      const kind = item.isDirectory() ? 'directory' : item.isFile() ? 'file' : 'unsupported';
      entries.set(name, kind);
      if (item.isDirectory()) await visit(name);
    }
  }
  await visit('');
  return entries;
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function compare(source, target) {
  const left = await realpath(source), right = await realpath(target);
  if (!path.relative(left, right)) throw Error('Choose two different directories.');
  const original = await inventory(left), copy = await inventory(right);
  const differences = [];
  let verifiedFiles = 0;
  for (const name of [...new Set([...original.keys(), ...copy.keys()])].sort()) {
    const a = original.get(name), b = copy.get(name);
    let issue;
    if (!a) issue = 'extra';
    else if (!b) issue = 'missing';
    else if (a !== b) issue = 'type-changed';
    else if (a === 'unsupported') issue = 'unsupported';
    else if (a === 'file') {
      const first = await digest(path.join(left, name));
      const second = await digest(path.join(right, name));
      if (first === second) verifiedFiles++;
      else issue = 'content-changed';
    }
    if (issue) differences.push({ path: name, issue });
  }
  return { verifiedFiles, differences };
}
const args = process.argv.slice(2);
try {
  if (args.length === 1 && args[0] === '--help') console.log('node compare.mjs SOURCE_FOLDER COPY_FOLDER');
  else {
    if (args.length !== 2) throw Error('Expected SOURCE_FOLDER COPY_FOLDER. See --help.');
    const report = await compare(...args);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.differences.length ? 1 : 0;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
