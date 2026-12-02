// node tools/shot.cjs <url> <out.png> [waitMs]
const { chromium } = require('./pw.cjs');
(async () => {
  const [u, out, wait = '90000'] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 860 } });
  pg.on('console', (m) => console.log('console:', m.text())); pg.on('pageerror', (e) => console.log('pageerror:', e.message));
  await pg.goto(u);
  try { await pg.waitForSelector('#out .card, #err:not([hidden])', { timeout: +wait }); } catch (e) { console.log('timeout'); }
  await pg.waitForTimeout(1500); await pg.screenshot({ path: out, fullPage: true }); await b.close();
})();
