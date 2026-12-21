import { NextRequest, NextResponse } from 'next/server';
import { maintenanceConfig } from './maintenance/config';
import { maintenanceHtml } from './maintenance/page';
import { lookupResponse, lookupAssets } from './maintenance/lookup';

const passthroughPrefixes = [
  '/api',
  '/_next',
  '/image',
  '/fonts',
  '/chain',
  '/cms',
  '/new-socket',
  '/signalr-hubs',
  '/Portkey_DID',
  '/Portkey_V2_DID',
];
const publicFiles = new Set(['/favicon.ico', '/next.svg', '/vercel.svg']);
const pluginPaths = new Set(['/nft', '/nftItem']);

const matchesPrefix = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const passthrough =
    publicFiles.has(pathname) || passthroughPrefixes.some((prefix) => matchesPrefix(pathname, prefix));

  if (maintenanceConfig.enabled && !passthrough) {
    if (maintenanceConfig.nodeLookup) {
      if (lookupAssets.has(pathname)) return NextResponse.next();
      const lookup = lookupResponse(request);
      if (lookup) return lookup;
    }

    return new NextResponse(request.method === 'HEAD' ? null : maintenanceHtml, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'CDN-Cache-Control': 'no-store',
        'Retry-After': String(maintenanceConfig.retryAfterSeconds),
        'Content-Security-Policy':
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (pluginPaths.has(pathname.replace(/\/$/, ''))) {
    return NextResponse.rewrite(new URL('/pluginsPage', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/:path*'],
};
