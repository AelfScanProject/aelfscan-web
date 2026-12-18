import assert from 'node:assert/strict';

function localUrl(value) {
  const url = new URL(value);
  assert.ok(['http:', 'https:'].includes(url.protocol), 'Use an HTTP(S) URL');
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Verification is restricted to localhost');
  return url;
}

const base = localUrl(process.argv[2] || 'http://127.0.0.1:3217');
const fixture = process.argv[3] ? localUrl(process.argv[3]) : null;
const checks = [];

async function upstreamRequests() {
  const response = await fetch(new URL('/__stats', fixture), { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  return (await response.json()).requests;
}

async function verifyPage(path, options = {}) {
  const response = await fetch(new URL(path, base), {
    ...options,
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  const html = await response.text();
  assert.equal(response.status, 503, path);
  assert.match(response.headers.get('content-type'), /text\/html/, path);
  assert.match(response.headers.get('cache-control'), /no-store/, path);
  assert.match(response.headers.get('retry-after'), /^\d+$/, path);
  if (options.method === 'HEAD') {
    assert.equal(html, '');
  } else {
    assert.match(html, /AelfScan is temporarily unavailable/, path);
    assert.doesNotMatch(html, /<script|__NEXT_DATA__|<iframe/i, path);
    assert.doesNotMatch(html, /(?:src|href)=["']https?:/i, path);
  }
  checks.push({ path, method: options.method || 'GET', rsc: Boolean(options.headers?.RSC), status: response.status });
}

try {
  const before = fixture ? await upstreamRequests() : null;
  for (const path of [
    '/',
    '/AELF',
    '/tDVV',
    '/tDVV/address/sample-address',
    '/AELF/tx/sample-hash?tab=logs',
    '/AELF/token/token.with.dots',
    '/nft',
    '/nftItem',
    '/pluginsPage',
    '/unknown/deep/link',
    '/apiary',
    '/images',
  ]) {
    await verifyPage(path);
  }
  await verifyPage('/AELF/tx/sample-hash', { method: 'HEAD' });
  await verifyPage('/AELF/tx/sample-hash?_rsc=sample', {
    headers: { RSC: '1', 'Next-Router-Prefetch': '1', Accept: 'text/x-component' },
  });
  for (const path of ['/image/aelfscan.svg', '/favicon.ico', '/fonts/Geist.woff2']) {
    const response = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, path);
    await response.arrayBuffer();
    checks.push({ path, status: response.status });
  }
  const after = fixture ? await upstreamRequests() : null;
  if (fixture) assert.equal(after - before, 0, 'Maintenance requests must never contact CMS or the business API');
  console.log(
    JSON.stringify(
      { passed: true, base: base.origin, checks, upstreamRequests: fixture ? after - before : null },
      null,
      2,
    ),
  );
} catch (error) {
  console.error('[maintenance-verification]', error);
  process.exitCode = 1;
}
