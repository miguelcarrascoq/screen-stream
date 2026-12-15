const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const RELEASE_TYPES = {
  feat: { bump: 'minor', category: 'Añadido' },
  fix: { bump: 'patch', category: 'Corregido' },
  perf: { bump: 'patch', category: 'Cambiado' },
};

function parseCommit(raw) {
  const text = String(raw)
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trim();
  if (!text || /^merge\b/i.test(text) || /^(fixup|squash)!/i.test(text)) return null;
  const subject = text.split('\n')[0].trim();
  const match = subject.match(/^(\w+)(?:\([^)]*\))?(!)?:\s+(.+)$/);
  if (!match) return null;
  const type = match[1].toLowerCase();
  const known = RELEASE_TYPES[type];
  const breakingNote = (text.match(/^BREAKING CHANGE:\s*(.+)$/m) || [])[1] || '';
  const breaking = Boolean(match[2]) || Boolean(breakingNote);
  if (!breaking && !known) return null;
  const bullets = [sentence(match[3])];
  if (breakingNote && sentence(breakingNote) !== bullets[0]) bullets.push(sentence(breakingNote));
  return {
    bump: breaking ? 'major' : known.bump,
    category: known ? known.category : 'Cambiado',
    bullets,
  };
}

function sentence(text) {
  const trimmed = String(text).trim();
  if (!trimmed) return trimmed;
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : capitalized + '.';
}

function bumpVersion(version, level) {
  const parts = String(version).split('.');
  if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) {
    throw new Error('La versión tiene que ser MAYOR.MENOR.PARCHE: ' + version);
  }
  const numbers = parts.map(Number);
  if (level === 'major') return (numbers[0] + 1) + '.0.0';
  if (level === 'minor') return numbers[0] + '.' + (numbers[1] + 1) + '.0';
  return numbers[0] + '.' + numbers[1] + '.' + (numbers[2] + 1);
}

function localDate(date) {
  const value = date || new Date();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return value.getFullYear() + '-' + month + '-' + day;
}

function insertRelease(markdown, entry) {
  const block = [
    '## [' + entry.version + '] - ' + entry.date,
    '',
    '### ' + entry.category,
    '',
    ...entry.bullets.map((bullet) => '- ' + bullet),
    '',
    '',
  ].join('\n');
  const marker = markdown.indexOf('\n## [');
  const next = marker === -1
    ? markdown.trimEnd() + '\n\n' + block
    : markdown.slice(0, marker + 1) + block + markdown.slice(marker + 1);
  return addReleaseLink(next, entry.version);
}

function addReleaseLink(markdown, version) {
  if (markdown.includes('[' + version + ']:')) return markdown;
  const sample = markdown.match(/\]: (https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/releases\/tag\/v)/);
  if (!sample) return markdown;
  return markdown.trimEnd() + '\n[' + version + ']: ' + sample[1] + version + '\n';
}

function replaceRootVersion(text, from, to) {
  const needle = '"version": "' + from + '"';
  const at = text.indexOf(needle);
  if (at === -1) throw new Error('No está la versión ' + from);
  return text.slice(0, at) + '"version": "' + to + '"' + text.slice(at + needle.length);
}

function replaceLockVersions(text, from, to) {
  const needle = '"version": "' + from + '"';
  let next = text;
  let fromIndex = 0;
  for (let n = 0; n < 2; n++) {
    const at = next.indexOf(needle, fromIndex);
    const any = next.indexOf('"version":', fromIndex);
    if (at === -1 || at !== any) throw new Error('package-lock.json no tiene las dos versiones raíz');
    next = next.slice(0, at) + '"version": "' + to + '"' + next.slice(at + needle.length);
    fromIndex = at + ('"version": "' + to + '"').length;
  }
  return next;
}

function readHeadVersion(root) {
  const result = spawnSync('git', ['show', 'HEAD:package.json'], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) return null;
  return JSON.parse(result.stdout).version;
}

function applyToTree(root, message, options) {
  const opts = options || {};
  const pkgPath = path.join(root, 'package.json');
  const lockPath = path.join(root, 'package-lock.json');
  const releasePath = path.join(root, 'RELEASE.md');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const release = fs.readFileSync(releasePath, 'utf8');
  const head = Object.prototype.hasOwnProperty.call(opts, 'headVersion') ? opts.headVersion : readHeadVersion(root);
  if (head && pkg.version !== head && release.includes('## [' + pkg.version + ']')) {
    return { changed: false, version: pkg.version, reason: 'already' };
  }
  const decision = parseCommit(message);
  if (!decision) return { changed: false, version: pkg.version, reason: 'noop' };
  const next = bumpVersion(pkg.version, decision.bump);
  fs.writeFileSync(pkgPath, replaceRootVersion(fs.readFileSync(pkgPath, 'utf8'), pkg.version, next));
  fs.writeFileSync(lockPath, replaceLockVersions(fs.readFileSync(lockPath, 'utf8'), pkg.version, next));
  fs.writeFileSync(releasePath, insertRelease(release, {
    version: next,
    date: opts.date || localDate(),
    category: decision.category,
    bullets: decision.bullets,
  }));
  return { changed: true, version: next, reason: decision.bump };
}

function stageVersionFiles(root) {
  const result = spawnSync('git', ['add', '--', 'package.json', 'package-lock.json', 'RELEASE.md'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || 'git add failed').trim());
  }
}

function main() {
  const messageFile = process.argv[2];
  if (!messageFile) {
    console.error('Uso: node scripts/version-commit.js <archivo-del-mensaje>');
    process.exit(1);
  }
  const root = path.join(__dirname, '..');
  const result = applyToTree(root, fs.readFileSync(messageFile, 'utf8'));
  if (!result.changed) return;
  stageVersionFiles(root);
  console.log('Versión ' + result.version);
}

module.exports = {
  parseCommit,
  bumpVersion,
  insertRelease,
  applyToTree,
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
