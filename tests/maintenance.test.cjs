const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NextRequest } = require('next/server');
const { middleware } = require('../.test-build/middleware');

const request = (path, options) => new NextRequest(new URL(path, 'http://localhost:3217'), options);

test('only supported HTML pages serve isolated node lookup during recovery', async () => {
  for (const path of [
    '/',
    '/AELF',
    '/tDVV',
    '/AELF/tx/' + 'a'.repeat(64),
    '/tDVV/block/123',
    '/AELF/block/' + 'b'.repeat(64),
    '/AELF/address/2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP',
    '/tDVV/address/ELF_2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP_tDVV',
    '/multiChain/address/ELF_2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP_AELF',
  ]) {
    const response = middleware(request(path));
    assert.equal(response.status, 200, path);
    assert.match(
      response.headers.get('content-security-policy'),
      /connect-src https:\/\/aelf-public-node.aelf.io https:\/\/tdvv-public-node.aelf.io;/,
    );
    assert.match(response.headers.get('cache-control'), /no-store/);
    const html = await response.text();
    assert.match(html, /\/lookup\/app.mjs/);
    assert.doesNotMatch(html, /__NEXT_DATA__|_next\/static|<iframe/);
  }
  assert.equal(await middleware(request('/', { method: 'HEAD' })).text(), '');
  assert.equal(middleware(request('/AELF/block/9007199254740992')).status, 503);
  assert.equal(
    middleware(request('/AELF/address/ELF_2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP_tDVV')).status,
    503,
  );
  for (const path of ['/AELF/address/foo', '/tDVV/tx/bad', '/AELF/block/0', '/other/block/12', '/lookup/other.js']) {
    assert.equal(middleware(request(path)).status, 503);
  }
});

test('pure maintenance still covers all page entry points when lookup is off', async (t) => {
  const { maintenanceConfig } = require('../.test-build/maintenance/config');
  const previous = maintenanceConfig.nodeLookup;
  t.after(() => {
    maintenanceConfig.nodeLookup = previous;
  });
  maintenanceConfig.nodeLookup = false;
  const paths = [
    '/',
    '/AELF',
    '/tDVV/address/sample-address',
    '/AELF/tx/sample-hash?tab=logs',
    '/AELF/token/token.with.dots',
    '/nft',
    '/nftItem',
    '/pluginsPage',
    '/unknown/deep/link',
    '/apiary',
    '/images',
  ];
  for (const path of paths) {
    const response = middleware(request(path));
    assert.equal(response.status, 503, path);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.get('retry-after'), /^\d+$/);
    const html = await response.text();
    assert.match(html, /AelfScan is temporarily unavailable/);
    assert.doesNotMatch(html, /<script|__NEXT_DATA__|googletagmanager|<iframe/i);
    assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);
  }
});

test('HEAD has the same maintenance headers and no body', async () => {
  const response = middleware(request('/AELF/tx/sample', { method: 'HEAD' }));
  assert.equal(response.status, 503);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(await response.text(), '');
});

test('RSC, prefetch and page POST requests cannot reach normal application rendering', () => {
  for (const options of [
    { headers: { RSC: '1', 'Next-Router-Prefetch': '1', Accept: 'text/x-component' } },
    { method: 'POST' },
  ]) {
    const response = middleware(request('/AELF?_rsc=sample', options));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('x-middleware-next'), null);
  }
});

test('API, proxy and static asset paths keep their existing routing', () => {
  const paths = [
    '/api',
    '/api/app/blockchain/blocks',
    '/_next/static/chunks/app.js',
    '/_next/image?url=test',
    '/image/aelfscan.svg',
    '/lookup/app.mjs',
    '/lookup/node.mjs',
    '/lookup/receipt.mjs',
    '/lookup/balance.mjs',
    '/lookup/style.css',
    '/fonts/Geist.woff2',
    '/favicon.ico',
    '/next.svg',
    '/vercel.svg',
    '/chain/api/blockChain/chainStatus',
    '/cms/items/globalConfig',
    '/new-socket/negotiate',
    '/signalr-hubs/overview',
    '/Portkey_DID/api/test',
    '/Portkey_V2_DID/api/test',
  ];
  for (const path of paths) {
    const response = middleware(request(path));
    assert.equal(response.headers.get('x-middleware-next'), '1', path);
    assert.equal(response.headers.get('x-middleware-rewrite'), null, path);
  }
});

test('turning maintenance off restores ordinary routes and the NFT plugin rewrites', () => {
  const { maintenanceConfig } = require('../.test-build/maintenance/config');
  const previous = maintenanceConfig.enabled;
  maintenanceConfig.enabled = false;
  try {
    for (const path of ['/', '/AELF/tx/sample', '/nfting', '/nftItems', '/nfts', '/nft/example', '/nftItem/example']) {
      assert.equal(middleware(request(path)).headers.get('x-middleware-next'), '1', path);
    }
    for (const path of ['/nft', '/nftItem', '/nft/', '/nftItem/']) {
      const response = middleware(request(path));
      assert.equal(response.headers.get('x-middleware-rewrite'), 'http://localhost:3217/pluginsPage', path);
    }
  } finally {
    maintenanceConfig.enabled = previous;
  }
});
