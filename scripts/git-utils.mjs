import { execFileSync } from 'node:child_process';

export function git(...args) {
  return execFileSync(
    'git',
    ['-c', `safe.directory=${process.cwd().replaceAll('\\', '/')}`, ...args],
    { encoding: 'utf8' },
  );
}

export function assertCommitTree() {
  if (
    git('diff', '--name-only').trim() ||
    git('ls-files', '--others', '--exclude-standard').trim()
  ) {
    throw new Error(
      'Stage all changes before committing (including new files). Validation must check exactly the commit contents; no files were staged or stashed automatically.',
    );
  }
  return git('ls-files', '--stage', '-z');
}
