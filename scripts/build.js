const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');

fs.copyFileSync(path.join(publicDir, 'viewer.html'), path.join(publicDir, 'index.html'));
fs.copyFileSync(path.join(root, 'src', 'sdp.js'), path.join(publicDir, 'sdp.js'));
