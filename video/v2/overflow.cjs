const { chromium } = require('../../tools/pw.cjs');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); await require('./local.cjs')(ctx);
  const pg = await ctx.newPage();
  await pg.goto('https://vnd-wallet-lens.surge.sh/?lang=vi&cur=vnd&a=' + (process.argv[2] || 'ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG'));
  await pg.waitForSelector('.summary', { timeout: 120000 });
  await pg.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  const r = await pg.evaluate(() => { const out = []; for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.right > innerWidth + 1) out.push([e.tagName, e.className, Math.round(b.right), (e.textContent || '').slice(0, 80)]); } return [document.documentElement.scrollWidth, out.slice(-15)]; });
  console.log(JSON.stringify(r, null, 1)); await b.close();
})();
