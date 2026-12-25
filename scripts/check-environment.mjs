import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const readJson = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const expectedNode = readFileSync(new URL('.nvmrc', root), 'utf8')
  .trim()
  .replace(/^v/, '');
assert.equal(
  process.versions.node,
  expectedNode,
  `Use Node ${expectedNode} from .nvmrc`,
);
const manifest = readJson('package.json');
const lock = readJson('package-lock.json');
const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
for (const name of Object.keys(dependencies)) {
  const installed = readJson(`node_modules/${name}/package.json`);
  assert.equal(
    installed.version,
    lock.packages[`node_modules/${name}`]?.version,
    `${name}: installed version differs from package-lock.json; run npm ci`,
  );
}
console.log(
  `Node ${expectedNode}; all ${Object.keys(dependencies).length} direct dependencies match package-lock.json`,
);
