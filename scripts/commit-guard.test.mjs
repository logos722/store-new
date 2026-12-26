import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertCommitTree, git } from './git-utils.mjs';

test('guard rejects untracked and partially staged files, accepts a fully staged tree', () => {
  const original = process.cwd();
  // Hooks may inherit GIT_INDEX_FILE/GIT_DIR; never use the real index in this fixture.
  const localKeys = git('rev-parse', '--local-env-vars').trim().split('\n');
  const savedEnv = new Map(localKeys.map(key => [key, process.env[key]]));
  for (const key of localKeys) delete process.env[key];
  const directory = mkdtempSync(path.join(tmpdir(), 'store-guard-'));
  try {
    process.chdir(directory);
    git('init', '--quiet');
    writeFileSync('sample.ts', 'export const value = 1;\n');
    assert.throws(assertCommitTree, /Stage all changes/);
    git('add', 'sample.ts');
    const staged = assertCommitTree();
    writeFileSync('sample.ts', 'export const value = 2;\n');
    assert.throws(assertCommitTree, /Stage all changes/);
    git('add', 'sample.ts');
    assert.notEqual(assertCommitTree(), staged);
  } finally {
    process.chdir(original);
    for (const [key, value] of savedEnv) {
      if (value !== undefined) process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
