const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseCommit, bumpVersion, applyToTree } = require('../scripts/version-commit');

const RELEASE = `# Historial

## [1.0.1] - 2026-12-14

### Corregido

- Algo.

[1.0.1]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.1
[1.0.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.0
`;

function tree(version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'espejo-version-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{\n  "name": "espejo",\n  "version": "' + version + '"\n}\n');
  fs.writeFileSync(path.join(root, 'package-lock.json'), '{\n  "name": "espejo",\n  "version": "' + version + '",\n  "packages": {\n    "": {\n      "version": "' + version + '"\n    },\n    "node_modules/ws": {\n      "version": "' + version + '"\n    }\n  }\n}\n');
  fs.writeFileSync(path.join(root, 'RELEASE.md'), RELEASE.replaceAll('1.0.1', version));
  return root;
}

test('feat sube menor y fix sube parche', () => {
  assert.equal(bumpVersion('1.0.1', 'major'), '2.0.0');
  assert.equal(bumpVersion('1.0.1', 'minor'), '1.1.0');
  assert.equal(bumpVersion('1.0.1', 'patch'), '1.0.2');
  assert.equal(parseCommit('feat: comparte el audio').bump, 'minor');
  assert.equal(parseCommit('fix: corrige el puerto').category, 'Corregido');
  assert.equal(parseCommit('perf: baja la latencia').category, 'Cambiado');
  assert.equal(parseCommit('docs: aclara el README'), null);
  assert.equal(parseCommit('Merge branch \'main\''), null);
});

test('un fix incompatible sube la versión mayor', () => {
  const parsed = parseCommit('fix!: cambia el puerto de la tele\n\nBREAKING CHANGE: el puerto pasa a 9500\n');
  assert.equal(parsed.bump, 'major');
  assert.deepEqual(parsed.bullets, ['Cambia el puerto de la tele.', 'El puerto pasa a 9500.']);
});

test('applyToTree escribe la versión y no repite un salto ya hecho', () => {
  const root = tree('1.0.1');
  const bumped = applyToTree(root, 'fix: cierra el puerto al salir', { date: '2026-12-14', headVersion: '1.0.1' });
  assert.equal(bumped.version, '1.0.2');
  const release = fs.readFileSync(path.join(root, 'RELEASE.md'), 'utf8');
  assert.match(release, /## \[1\.0\.2\] - 2026-12-14\n\n### Corregido\n\n- Cierra el puerto al salir\./);
  assert.match(release, /\[1\.0\.2\]: https:\/\/github\.com\/miguelcarrascoq\/screen-stream\/releases\/tag\/v1\.0\.2/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '1.0.2');
  const lock = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
  assert.equal(lock.split('"version": "1.0.2"').length - 1, 2);
  assert.equal(lock.split('"version": "1.0.1"').length - 1, 1);
  const again = applyToTree(root, 'fix: otro arreglo', { date: '2026-12-14', headVersion: '1.0.1' });
  assert.equal(again.reason, 'already');
  assert.equal(again.version, '1.0.2');
  fs.rmSync(root, { recursive: true, force: true });
});
