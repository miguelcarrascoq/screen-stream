const test = require('node:test');
const assert = require('node:assert/strict');
const { publicIPv4s } = require('../src/lan');

test('publicIPv4s skips internal addresses and IPv6', () => {
  const addresses = publicIPv4s({
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    eth0: [
      { address: '192.168.1.23', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    wlan0: [{ address: '10.0.0.8', family: 4, internal: false }],
  });
  assert.deepEqual(addresses, ['192.168.1.23', '10.0.0.8']);
});
