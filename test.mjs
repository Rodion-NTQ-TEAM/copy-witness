import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('CLI validates a copy and locates equal-length corruption, missing and extra entries', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'copy-witness-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('compare.mjs', import.meta.url)), ...args],
    { cwd: root, encoding: 'utf8' });
  for (const dir of ['original','copy']) {
    await mkdir(path.join(root, dir, 'Фото'), { recursive: true });
    await writeFile(path.join(root, dir, 'Фото','frame'), 'abcd');
  }
  const ok = run('original','copy');
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).verifiedFiles, 1);
  await mkdir(path.join(root,'copy','archive'));
  await writeFile(path.join(root,'copy','archive','old.jpg'),'archive');
  const subset = run('--allow-extra','original','copy');
  assert.equal(subset.status, 0);
  assert.deepEqual(JSON.parse(subset.stdout), {verifiedFiles:1, differences:[]});
  await rm(path.join(root,'copy','archive'), {recursive:true});
  await writeFile(path.join(root,'copy','Фото','frame'), 'abce');
  await mkdir(path.join(root,'original','empty'));
  await writeFile(path.join(root,'copy','extra'), '');
  const changed = run('original','copy');
  assert.equal(changed.status, 1);
  const mismatch = run('--allow-extra','original','copy');
  assert.equal(mismatch.status, 1);
  assert.deepEqual(JSON.parse(mismatch.stdout).differences, [
    {path:'empty',issue:'missing'}, {path:'Фото/frame',issue:'content-changed'}
  ]);
  assert.deepEqual(JSON.parse(changed.stdout).differences, [
    {path:'empty',issue:'missing'}, {path:'extra',issue:'extra'}, {path:'Фото/frame',issue:'content-changed'}
  ]);
  assert.equal(run('original','missing').status, 2);
  assert.equal(run('original','original').status, 2);
});
