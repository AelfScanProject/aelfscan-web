const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NextRequest } = require('next/server');
const { middleware } = require('../.test-build/middleware');

const request = (path, options) => new NextRequest(new URL(path, 'http://localhost:3217'), options);

test('all page entry points show an uncached, independent maintenance page', async () => {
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
    const response = middleware(request('/AELF/tx/sample?_rsc=sample', options));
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
