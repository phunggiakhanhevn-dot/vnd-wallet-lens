// Captures crisp (3x) screenshots of the LIVE app + element boxes (page CSS px) for the v2 demo video.
const { chromium } = require('../../tools/pw.cjs');
const fs = require('fs');
const B = process.env.BASE || 'https://vnd-wallet-lens.surge.sh';
const BIG = 'ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG';
const W2 = '6Y5urCe3W7CEt2PbbAQFhqoXxeZAKMtBHvNsNh2v5G7y';
const W3 = '5MfuqNSawthUL1qdJJTN8DauQvJYSUkuuZuySXuVc6Tz';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const OUT = __dirname + '/cap/'; const meta = {};
const texts = {};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 3 });
  await require('./local.cjs')(ctx);
  const pg = await ctx.newPage();
  const box = (q) => pg.evaluate((q) => {
    const find = (q) => {
      if (q.text) { const els = [...document.querySelectorAll(q.sel || '*')].filter((e) => e.textContent.includes(q.text)); return els[q.last ? els.length - 1 : 0]; }
      return document.querySelectorAll(q.sel)[q.i || 0];
    };
    const e = find(q); if (!e) return null; const r = e.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  }, q);
  const boxes = async (name, spec) => { const m = {}; for (const [k, q] of Object.entries(spec)) m[k] = await box(typeof q === 'string' ? { sel: q } : q); meta[name] = { ...(meta[name] || {}), boxes: m, height: await pg.evaluate(() => document.documentElement.scrollHeight) }; };
  const full = async (name, spec = {}) => { await pg.waitForTimeout(500); await boxes(name, spec); await pg.screenshot({ path: OUT + name + '.png', fullPage: true }); console.log('shot', name, JSON.stringify(meta[name].boxes).slice(0, 300)); };
  // clipped full-page shot (for very long pages); boxes stay in page coords, meta.oy = clip top
  const clipShot = async (name, spec, y0, h) => { await pg.waitForTimeout(500); await boxes(name, spec); meta[name].oy = y0; await pg.screenshot({ path: OUT + name + '.png', fullPage: true, clip: { x: 0, y: y0, width: 1280, height: h } }); console.log('clip', name, JSON.stringify(meta[name].boxes).slice(0, 300)); };
  const view = async (name) => { await pg.screenshot({ path: OUT + name + '.png' }); };
  const check = async (addr) => { await pg.evaluate(() => window.scrollTo(0, 0)); await pg.fill('#addr', addr); await pg.click('#go'); await pg.waitForSelector('#out .card', { timeout: 180000 }); await pg.waitForTimeout(800); };

  await pg.goto(B + '/?lang=vi&cur=vnd'); await pg.evaluate(() => localStorage.clear());
  await pg.goto(B + '/?lang=vi&cur=vnd'); await pg.waitForSelector('#trending:not([hidden])', { timeout: 60000 }); await pg.waitForTimeout(1200);
  await full('home_vi', { h1: 'h1', search: '.search', trending: '#trending', lang: '#lang', cur: '#cur' });
  await pg.click('#lang'); await pg.waitForTimeout(600);
  await full('home_en', { h1: 'h1', search: '.search', trending: '#trending', lang: '#lang', cur: '#cur' });
  // typing sequence (viewport only)
  await pg.click('#addr'); let n = 0;
  for (let i = 1; i <= BIG.length; i++) { await pg.keyboard.type(BIG[i - 1]); if (i % 3 === 0 || i === BIG.length) await view('type_' + String(n++).padStart(2, '0')); }
  meta.type = { n };
  await pg.click('#go'); await pg.waitForTimeout(250); await view('load_0');
  await pg.waitForTimeout(1500); await view('load_1');
  await pg.waitForSelector('.summary', { timeout: 180000 }); await pg.waitForTimeout(1200);
  await full('w1', { summary: '.summary', paper: '.summary .twin > div:nth-child(1)', paperBig: '.summary .twin > div:nth-child(1) .big', sell: '.summary .twin > div:nth-child(2)', sellBig: '.summary .twin > div:nth-child(2) .big', help: '.summary .help', bar: '.summary .bar', legend: '.summary .legend', pnl: '.summary .pnl', callout: '.summary .callout', holdings: '#out h2', row1: '.list .row', row1flags: '.list .row .flags', fee: { sel: '.list .row .flags li', text: '%' }, liq: { sel: '.list .row .flags li', i: 1 }, liq2: { sel: '.list .row .flags li', i: 2 }, srcTag: { sel: '.list .row .flags li .src' }, srcTag2: { sel: '.list .row .flags li .src', i: 1 }, row1head: '.list .row summary', row1facts: '.list .row .facts', row2: { sel: '.list .row', i: 1 }, group: '.group > summary' });
  // a spam-named airdrop: open its row
  const sy = await pg.evaluate(() => { const r = [...document.querySelectorAll('.list .row')].find((e) => e.textContent.includes('looks like an ad')); if (!r) return null; r.open = true; return r.getBoundingClientRect().top + scrollY; });
  if (sy != null) await clipShot('w1_spam', { row: { sel: '.list .row', text: 'looks like an ad' }, flag: { sel: '.list .row .flags li', text: 'looks like an ad' } }, Math.max(0, sy - 300), 1100);
  const gy = await pg.evaluate(() => { const g = document.querySelector('.group'); g.open = true; return g.getBoundingClientRect().top + scrollY; });
  await clipShot('w1_group', { gsum: '.group > summary', g1: '.group .row', g2: { sel: '.group .row', i: 1 }, g3: { sel: '.group .row', i: 2 }, g4: { sel: '.group .row', i: 3 } }, Math.max(0, gy - 400), 1200);
  await pg.selectOption('#cur', 'luong'); await pg.waitForTimeout(600);
  await full('w1_gold', { summary: '.summary', paperBig: '.summary .twin > div:nth-child(1) .big', sellBig: '.summary .twin > div:nth-child(2) .big', cur: '#cur' });
  await pg.click('#lang'); await pg.waitForTimeout(600);
  await full('w1_gold_vi', { summary: '.summary', paperBig: '.summary .twin > div:nth-child(1) .big', sellBig: '.summary .twin > div:nth-child(2) .big', cur: '#cur', lang: '#lang' });
  await pg.click('#lang'); await pg.selectOption('#cur', 'vnd'); await pg.waitForTimeout(400);
  // wallet 2: PnL + Token-2022 traps
  await check(W2);
  await full('w2', { summary: '.summary', paperBig: '.summary .twin > div:nth-child(1) .big', pnl: '.summary .pnl', ant: { sel: '.list .row', text: 'Anthropic' }, antFlags: { sel: '.list .row .flags', text: 'delegate' }, delegate: { sel: '.list .row .flags li', text: 'delegate' }, antFacts: { sel: '.list .row .facts', text: 'avg' }, avg: { sel: '.list .row .facts > div', text: 'avg' }, unreal: { sel: '.list .row .facts > div', text: 'on paper now' } });
  await pg.click('#srcbox > summary'); await pg.waitForTimeout(400);
  const sy2 = await pg.evaluate(() => document.querySelector('#srcbox').getBoundingClientRect().top + scrollY);
  await clipShot('src', { src: '#srcbox', list: '#srclist', footer: 'footer' }, Math.max(0, sy2 - 500), 1400);
  await pg.click('#srcbox > summary');
  // wallet 3: reclaimable rent
  await check(W3);
  await full('w3', { summary: '.summary', rent: '.callout.ok', pnl: '.summary .pnl' });
  // check before you buy: a young trending token
  await pg.goto(B + '/?lang=en&cur=vnd'); await pg.waitForSelector('#trending:not([hidden])', { timeout: 60000 }); await pg.waitForTimeout(1200);
  const chips = await pg.$$('#trending .chip'); let pick = 0;
  for (let i = 0; i < chips.length; i++) { const tx = await chips[i].innerText(); if (/\d+\s?(h|hour|hours)\b/i.test(tx) && !/\d+\s?days?/.test(tx)) { pick = i; break; } }
  await full('trend', { trending: '#trending', chip: { sel: '#trending .chip', i: pick } });
  meta.trend.pickText = await chips[pick].innerText();
  await chips[pick].click(); await pg.waitForSelector('.card.token', { timeout: 120000 }); await pg.waitForTimeout(1000);
  await full('tok', { card: '.card.token', pill: '.card.token .pill.big', head: '.card.token .tokhead', flags: '.card.token .flags', facts: '.card.token .facts', whatif: '.whatif', f1: '.card.token .flags li', f2: { sel: '.card.token .flags li', i: 1 } });
  await pg.fill('#wi', ''); await pg.type('#wi', '20000000', { delay: 30 }); await pg.waitForTimeout(800);
  await full('tok_wi', { card: '.card.token', whatif: '.whatif', wiout: '#wiout', wi: '#wi' });
  await check(USDC);
  await full('usdc', { card: '.card.token', pill: '.card.token .pill.big', flags: '.card.token .flags', freeze: { sel: '.card.token .flags li', text: 'freeze' } });
  // phone view (Vietnamese)
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await require('./local.cjs')(m); const mp = await m.newPage();
  await mp.goto(B + '/?lang=vi&cur=vnd&a=' + BIG); await mp.waitForSelector('.summary', { timeout: 180000 }); await mp.waitForTimeout(1500);
  await mp.evaluate(() => window.scrollTo(0, document.querySelector('.summary').getBoundingClientRect().top + scrollY - 70)); await mp.waitForTimeout(600);
  await mp.screenshot({ path: OUT + 'phone_vi.png' });
  await mp.goto(B + '/?lang=vi&cur=vnd'); await mp.waitForSelector('#trending:not([hidden])', { timeout: 60000 }); await mp.waitForTimeout(800);
  await mp.screenshot({ path: OUT + 'phone_home.png' });
  fs.writeFileSync(OUT + 'meta.json', JSON.stringify(meta, null, 1));
  await b.close(); console.log('done');
})().catch((e) => { console.error(e); fs.writeFileSync(OUT + 'meta.json', JSON.stringify(meta, null, 1)); process.exit(1); });
