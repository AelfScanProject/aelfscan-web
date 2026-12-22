import { NextRequest, NextResponse } from 'next/server';
import Search from '@ant-design/icons-svg/lib/asn/SearchOutlined';
import Refresh from '@ant-design/icons-svg/lib/asn/ReloadOutlined';
import Info from '@ant-design/icons-svg/lib/asn/InfoCircleOutlined';
import Block from '@ant-design/icons-svg/lib/asn/BlockOutlined';
import Shield from '@ant-design/icons-svg/lib/asn/SafetyCertificateOutlined';
import { maintenanceConfig } from './config';

export const lookupAssets = new Set([
  '/lookup/app.mjs',
  '/lookup/node.mjs',
  '/lookup/receipt.mjs',
  '/lookup/balance.mjs',
  '/lookup/style.css',
]);
const route = /^\/(?:AELF|tDVV)(?:\/(?:tx\/[a-f0-9A-F]{64}|block\/(?:[a-f0-9A-F]{64}|[1-9]\d{0,15})))?\/?$/;
const { nodes } = maintenanceConfig;
function isAddressRoute(pathname: string) {
  const match = pathname.match(
    /^\/(AELF|tDVV|multiChain)\/address\/(?:ELF_[1-9A-HJ-NP-Za-km-z]{36,50}_(AELF|tDVV)|[1-9A-HJ-NP-Za-km-z]{36,50})\/?$/,
  );
  if (!match) return false;
  const [, chain, suffix] = match;
  return chain === 'multiChain' ? !!suffix : !suffix || chain === suffix;
}
const icon = ({ icon }: typeof Search) => {
  if (typeof icon === 'function') throw new Error('Expected a static Ant Design icon');
  return `<svg width="20" height="20" viewBox="${icon.attrs.viewBox}" fill="currentColor" aria-hidden="true">${icon.children?.map((child) => `<path d="${child.attrs.d}"/>`).join('')}</svg>`;
};

const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>aelfscan | Blockchain Explorer</title>
<link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/lookup/style.css">
<script type="module" src="/lookup/app.mjs"></script></head>
<body>
<header><div class="wrap bar">
<a href="/" aria-label="aelfscan home"><img width="139" height="30" src="/image/aelfscan.svg" alt="aelfscan"></a>
<nav aria-label="Network">
<a href="/AELF" data-node="${nodes.AELF}"><img src="/image/mianChainLogo.svg" alt="" width="20" height="20"><span>MainChain</span> AELF</a>
<a href="/tDVV" data-node="${nodes.tDVV}"><img src="/image/dappChainLogo.svg" alt="" width="20" height="20"><span>SideChain</span> tDVV</a>
</nav></div></header>
<main>
<section class="search"><div class="wrap">
<h1>Blockchain Explorer</h1>
<form role="search"><input aria-label="Address, transaction ID, block hash or height" type="search" autocomplete="off" spellcheck="false" placeholder="Address, Tx ID, block hash or height" required>
<button id="submit" aria-label="Search" title="Search" disabled>${icon(Search)}<span>Search</span></button></form>
<p id="feedback" role="alert" hidden></p>
<noscript>Enable JavaScript to query public nodes. Other explorer services are temporarily unavailable.</noscript>
<div class="stats">
<div>${icon(Block)}<div>Latest block<a id="latest">...</a></div></div>
<div>${icon(Shield)}<div>Last irreversible block<a id="lib">...</a></div></div>
<button id="refresh" title="Refresh data" aria-label="Refresh data">${icon(Refresh)}</button>
</div></div></section>
<div class="wrap">
<aside>${icon(Info)}<div><strong>Partial service</strong> &nbsp; Public nodes provide balances, blocks and transactions. Other services are being restored.</div></aside>
<template id="address-view">
<h2>Address balance</h2>
<dl><dt>Address</dt><dd id="account"></dd><dt>Network</dt><dd id="chain"></dd></dl>
<div class="balance">
<div><label for="token">Token symbol</label>
<form id="token-form"><input id="token" placeholder="e.g. ELF, USDT" autocomplete="off" spellcheck="false" autocapitalize="characters" required>
<button>Query</button></form></div>
<div><span>Current balance</span><div id="amount"></div></div>
</div>
</template>
<section id="result" aria-live="polite">Connecting to the node...</section>
</div></main>
<footer class="wrap"><span>aelfscan</span><span id="source"></span></footer>
</body></html>`;

export function lookupResponse(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const height = pathname.match(/\/block\/(\d{16})\/?$/)?.[1];
  if (
    (height && !Number.isSafeInteger(Number(height))) ||
    (pathname !== '/' && !route.test(pathname) && !isAddressRoute(pathname)) ||
    !['GET', 'HEAD'].includes(request.method) ||
    request.headers.has('rsc') ||
    request.headers.has('next-router-prefetch')
  )
    return;
  return new NextResponse(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'CDN-Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; connect-src ${Object.values(nodes).join(' ')}; img-src 'self'; font-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
