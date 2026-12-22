import { maintenanceConfig } from './config';

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });

export const maintenanceHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="AelfScan is restoring its data services. Explorer queries are temporarily unavailable." />
    <meta name="theme-color" content="#f6f9ff" />
    <title>${escapeHtml(maintenanceConfig.title)}</title>
    <link rel="icon" href="/favicon.ico" />
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        color: #142238;
        background: #f6f9ff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .shell { min-height: 100vh; display: flex; flex-direction: column; }
      header {
        width: min(1120px, 100%);
        margin: 0 auto;
        padding: 34px 32px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
      }
      .brand { display: block; width: 139px; height: 30px; }
      .header-label { color: #67758b; font-size: 13px; letter-spacing: .02em; }
      main { flex: 1; width: 100%; padding: 44px 24px 72px; display: grid; place-items: center; }
      article {
        width: min(700px, 100%);
        padding: 52px 56px 40px;
        background: #fff;
        border: 1px solid #e4ebf5;
        border-radius: 24px;
        box-shadow: 0 18px 60px -30px #22477826;
      }
      .service-icon {
        width: 68px;
        height: 68px;
        margin-bottom: 32px;
        display: grid;
        place-items: center;
        background: #edf4ff;
        border: 1px solid #dce9ff;
        border-radius: 20px;
        color: #2463eb;
      }
      .eyebrow { margin: 0 0 14px; color: #527092; font-size: 11px; font-weight: 700; letter-spacing: .16em; }
      h1 { max-width: 560px; margin: 0; font-size: clamp(30px, 4.5vw, 44px); font-weight: 650; line-height: 1.16; letter-spacing: -.035em; }
      .description { margin: 22px 0 28px; color: #5a687d; font-size: 17px; line-height: 1.7; }
      .status { display: inline-flex; align-items: center; gap: 9px; color: #82591d; font-size: 13px; font-weight: 600; }
      .status-dot { width: 7px; height: 7px; background: #ce9234; border-radius: 50%; box-shadow: 0 0 0 4px #fff4e2; }
      .caution { margin: 20px 0 28px; padding: 18px 20px; border: 1px solid #e7edf5; border-radius: 12px; background: #f8fafd; color: #58677b; font-size: 14px; line-height: 1.65; }
      .reload { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 44px; padding: 12px 20px; border-radius: 9px; color: #fff; background: #2463eb; font-size: 14px; font-weight: 600; text-decoration: none; }
      .reload:hover { background: #184fc8; }
      .reload:focus-visible { outline: 3px solid #91b5ff; outline-offset: 4px; }
      .update { margin: 28px 0 0; padding-top: 24px; border-top: 1px solid #edf1f7; color: #6c788a; font-size: 13px; line-height: 1.7; }
      footer { padding: 0 24px 28px; color: #8591a2; text-align: center; font-size: 12px; }
      @media (max-width: 540px) {
        header { padding: 25px 24px; }
        .brand { width: 120px; height: 26px; }
        .header-label { font-size: 12px; }
        main { padding: 22px 16px 38px; }
        article { padding: 32px 24px; border-radius: 18px; }
        .service-icon { margin-bottom: 25px; width: 58px; height: 58px; border-radius: 17px; }
        .description { font-size: 15px; }
        .caution { padding: 16px; }
        .reload { width: 100%; }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <header>
        <img class="brand" src="/image/aelfscan.svg" alt="aelfscan" width="139" height="30" />
        <span class="header-label">Service update</span>
      </header>
      <main>
        <article aria-labelledby="maintenance-title">
          <div class="service-icon" aria-hidden="true">
            <svg width="34" height="34" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <ellipse cx="14" cy="8" rx="9" ry="4" />
              <path d="M5 8v7c0 2.2 4 4 9 4M23 8v5M5 15v7c0 2.2 4 4 9 4" />
              <path d="M20 21a5 5 0 0 1 8-2l1 1M29 16v4h-4M29 24a5 5 0 0 1-8 2l-1-1M20 29v-4h4" />
            </svg>
          </div>
          <p class="eyebrow">SERVICE NOTICE</p>
          <h1 id="maintenance-title">${escapeHtml(maintenanceConfig.title)}</h1>
          <p class="description">${escapeHtml(maintenanceConfig.nodeLookup ? 'This page is unavailable during data recovery. You can still look up balances, blocks and transactions.' : maintenanceConfig.description)}</p>
          ${maintenanceConfig.nodeLookup ? '<p><a href="/">Search balances, blocks and transactions</a></p>' : ''}
          <div class="status"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(maintenanceConfig.status)}</div>
          <p class="caution">${escapeHtml(maintenanceConfig.caution)}</p>
          <a class="reload" href="">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 19.5 10M4.5 14A8 8 0 0 0 18 18" /></svg>
            Reload page
          </a>
          <p class="update">${escapeHtml(maintenanceConfig.update)}</p>
        </article>
      </main>
      <footer>aelfscan &middot; Blockchain explorer</footer>
    </div>
  </body>
</html>`;
