const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const gitHooks = path.join(root, '.git', 'hooks');
if (!fs.existsSync(gitHooks)) process.exit(0);

const source = path.join(root, 'scripts', 'git-hooks', 'commit-msg');
const target = path.join(gitHooks, 'commit-msg');
if (fs.existsSync(target)) {
  const current = fs.readFileSync(target, 'utf8');
  if (!current.includes('scripts/version-commit.js')) {
    console.error('Ya hay un hook commit-msg distinto. No lo reemplacé.');
    process.exit(1);
  }
}
fs.copyFileSync(source, target);
fs.chmodSync(target, 0o755);
