const os = require('os');

function isIPv4(net) {
  return net.family === 'IPv4' || net.family === 4;
}

function publicIPv4s(interfaces) {
  const addresses = [];
  for (const name of Object.keys(interfaces || {})) {
    for (const net of interfaces[name] || []) {
      if (isIPv4(net) && !net.internal) addresses.push(net.address);
    }
  }
  return addresses;
}

function lanIPv4s() {
  return publicIPv4s(os.networkInterfaces());
}

function viewerUrls(port, token) {
  return lanIPv4s().map((ip) => 'http://' + ip + ':' + port + '/v/' + token + '/');
}

module.exports = { isIPv4, publicIPv4s, lanIPv4s, viewerUrls };
