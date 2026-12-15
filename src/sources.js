var SYSTEM_WINDOW_NAMES = {
  dock: true,
  'control center': true,
  'centro de control': true,
  'notification center': true,
  'centro de notificaciones': true,
  'window server': true,
  menubar: true,
  'menu bar': true,
  'barra de menús': true,
  'barra de menus': true,
  statusindicator: true,
  spotlight: true,
  siri: true,
  'program manager': true,
  'windows input experience': true,
  'microsoft text input application': true,
  'windows shell experience host': true,
};

function sourceKind(id) {
  if (typeof id !== 'string') return '';
  if (id.indexOf('window:') === 0) return 'window';
  if (id.indexOf('screen:') === 0) return 'screen';
  return '';
}

function windowHandle(id) {
  var parts = String(id || '').split(':');
  if (parts[0] !== 'window' || !parts[1]) return '';
  return parts[1];
}

function isSystemWindowName(name) {
  var trimmed = String(name || '').replace(/^\s+|\s+$/g, '');
  if (!trimmed) return true;
  if (SYSTEM_WINDOW_NAMES[trimmed.toLowerCase()]) return true;
  return /^item-\d+$/i.test(trimmed);
}

function isOwnWindow(id, ownIds) {
  var handle = windowHandle(id);
  var ids = ownIds || [];
  for (var i = 0; i < ids.length; i++) {
    if (ids[i] === id) return true;
    if (handle && windowHandle(ids[i]) === handle) return true;
  }
  return false;
}

function presentableSources(sources, options) {
  var opts = options || {};
  var kind = opts.kind || '';
  var ownIds = opts.ownIds || [];
  var result = [];
  var list = sources || [];
  for (var i = 0; i < list.length; i++) {
    var source = list[i];
    if (!source) continue;
    var idKind = sourceKind(source.id);
    if (!idKind) continue;
    if (kind && idKind !== kind) continue;
    if (isOwnWindow(source.id, ownIds)) continue;
    if (idKind === 'window' && isSystemWindowName(source.name)) continue;
    result.push(source);
  }
  return result;
}

function pickSource(sources, selectedId) {
  var kind = sourceKind(selectedId);
  if (!kind) return null;
  var list = sources || [];
  for (var i = 0; i < list.length; i++) {
    var source = list[i];
    if (source && source.id === selectedId && sourceKind(source.id) === kind) return source;
  }
  return null;
}

module.exports = {
  sourceKind: sourceKind,
  isSystemWindowName: isSystemWindowName,
  presentableSources: presentableSources,
  pickSource: pickSource,
};
