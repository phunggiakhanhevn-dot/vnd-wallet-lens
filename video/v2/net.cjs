const { chromium } = require('../../tools/pw.cjs');
const A = process.argv[2] || '6Y5urCe3W7CEt2PbbAQFhqoXxeZAKMtBHvNsNh2v5G7y';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext(); await require('./local.cjs')(ctx); const pg = await ctx.newPage(); const t0 = Date.now(); const st = new Map();
  pg.on('request', r => st.set(r, Date.now()));
  pg.on('requestfinished', async r => { const res = await r.response(); if (res && res.status()>=400) { try { console.log('   BODY', (await res.text()).slice(0,160), res.headers()['x-upstream']); } catch {} } const u=r.url(); if(!/surge\.sh\/(app|core|i18n|style|config|fav)/.test(u)) console.log(((st.get(r)-t0)/1000).toFixed(1), ((Date.now()-st.get(r))/1000).toFixed(1)+'s', res && res.status(), r.method(), u.replace(/^https:\/\/[^/]+/, '').slice(0,110), r.method()==='POST' ? (r.postData()||'').slice(0,80) : ''); });
  pg.on('requestfailed', r => console.log('FAIL', ((Date.now()-t0)/1000).toFixed(1), r.url().slice(0,100), r.failure()?.errorText));
  await pg.goto('https://vnd-wallet-lens.surge.sh/?lang=vi&cur=vnd&a=' + A);
  await pg.waitForSelector('.summary, .card.token, #err:not([hidden])', { timeout: 180000 });
  console.log('DONE', (Date.now() - t0) / 1000);
  await b.close();
})();
