import { readFile } from 'node:fs/promises';
import * as prettier from 'prettier';
import { git } from './git-utils.mjs';

// HEAD covers staged and unstaged changes; untracked files are included for manual validation.
const files = new Set(
  [
    ...git(
      'diff',
      ...(process.env.CI ? ['HEAD^', 'HEAD'] : ['HEAD']),
      '--name-only',
      '--diff-filter=ACMR',
      '-z',
    ).split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ].filter(Boolean),
);
let failed = false;
for (const file of files) {
  if (!/\.(?:[cm]?[jt]sx?|s?css|json|ya?ml)$/.test(file)) continue;
  const info = await prettier.getFileInfo(file, {
    ignorePath: '.prettierignore',
  });
  if (info.ignored || !info.inferredParser) continue;
  const options = await prettier.resolveConfig(file);
  if (
    !(await prettier.check(await readFile(file, 'utf8'), {
      ...options,
      filepath: file,
      endOfLine: 'auto',
    }))
  ) {
    console.error(`Formatting failed: ${file}`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log(`Formatting checked for changed files (${files.size} candidates).`);
