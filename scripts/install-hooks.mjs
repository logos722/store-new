import { existsSync, chmodSync } from 'node:fs';
import { git } from './git-utils.mjs';

// Docker build contexts and packaged sources have no repository metadata.
if (existsSync('.git') && !process.env.CI) {
  let existing = '';
  try {
    existing = git('config', '--get', 'core.hooksPath').trim();
  } catch {
    /* unset */
  }
  if (existing && existing !== '.githooks')
    throw new Error(
      `Existing hooksPath=${existing}; integrate .githooks/pre-commit before changing it.`,
    );
  if (
    !existing &&
    existsSync(git('rev-parse', '--git-path', 'hooks/pre-commit').trim())
  ) {
    throw new Error(
      'Existing pre-commit hook found; integrate it before installing project hooks.',
    );
  }
  git('config', '--local', 'core.hooksPath', '.githooks');
  chmodSync('.githooks/pre-commit', 0o755);
  console.log('Installed project pre-commit guard.');
}
