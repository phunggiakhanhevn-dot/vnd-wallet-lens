// Captures README screenshots from a running server (default http://127.0.0.1:8787)
const { chromium } = require('./pw.cjs');
const B = process.env.BASE || 'http://127.0.0.1:8787';
const shots = [
  ['01-home.png', '/?lang=en&cur=vnd', null],
  ['02-wallet-vi.png', '/?lang=vi&cur=vnd&a=ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG', '.summary'],
  ['03-token-new.png', `/?lang=en&cur=vnd&a=${process.argv[2] || 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'}`, '.card.token'],
  ['04-usdc.png', '/?lang=en&cur=usd&a=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', '.card.token'],
];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const [f, u, sel] of shots) {
    const pg = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    await pg.goto(B + u);
    if (sel) { await pg.waitForSelector(sel, { timeout: 240000 }); await pg.waitForTimeout(800); await pg.evaluate((s) => window.scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - 70), sel); }
    else { await pg.waitForSelector('#trending:not([hidden])', { timeout: 60000 }).catch(() => {}); }
    await pg.waitForTimeout(700);
    await pg.screenshot({ path: 'screenshots/' + f }); await pg.close(); console.log('shot', f);
  }
  await b.close();
})();
