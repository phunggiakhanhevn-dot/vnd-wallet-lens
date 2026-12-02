// Records one continuous screen capture of the live app, logging where each narration segment starts.
const { chromium } = require('../tools/pw.cjs');
const fs = require('fs');
const segs = JSON.parse(fs.readFileSync(__dirname + '/work/segments_timed.json'));
const D = Object.fromEntries(segs.map((s) => [s.id, s.dur]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const WALLET = 'ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: __dirname + '/work/rec', size: { width: 1280, height: 720 } } });
  const pg = await ctx.newPage(); const t0 = Date.now(); const marks = {};
  const now = () => (Date.now() - t0) / 1000;
  const until = async (id) => { const end = marks[id] + D[id] + 0.6; while (now() < end) await pg.waitForTimeout(100); };
  const smooth = (y) => pg.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);
  const scrollTo = (sel, off = 80) => pg.evaluate(([s, o]) => { const e = document.querySelector(s); if (e) window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - o, behavior: 'smooth' }); }, [sel, off]);
  await pg.goto(BASE + '/?lang=vi&cur=vnd'); await pg.waitForSelector('#trending:not([hidden])', { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(1500);
  // wallet
  marks.wallet = now();
  await pg.click('#addr'); await pg.type('#addr', WALLET, { delay: 35 });
  await pg.click('#go');
  await pg.waitForSelector('.summary', { timeout: 120000 }); await pg.waitForTimeout(400);
  await scrollTo('.summary', 70);
  await until('wallet');
  // flags
  marks.flags = now();
  await scrollTo('.list .row', 70); await pg.waitForTimeout(7500);
  await scrollTo('.group', 200); await pg.waitForTimeout(1200);
  await pg.click('.group > summary'); await pg.waitForTimeout(1500); await smooth(await pg.evaluate(() => scrollY + 260));
  await until('flags');
  // token: a young trending token
  marks.token = now();
  await smooth(0); await pg.waitForTimeout(900);
  const chips = await pg.$$('#trending .chip'); let pick = chips[0];
  for (const c of chips) { const tx = await c.innerText(); if (/\d+\s?(h|giờ)/.test(tx)) { pick = c; break; } }
  await pick.click(); await pg.waitForSelector('.card.token', { timeout: 60000 }); await pg.waitForTimeout(300);
  await scrollTo('.card.token', 70); await pg.waitForTimeout(3500);
  await pg.fill('#wi', ''); await pg.type('#wi', '20000000', { delay: 120 }); await pg.waitForTimeout(400);
  await scrollTo('.whatif', 250);
  await until('token');
  // usdc
  marks.usdc = now();
  await smooth(0); await pg.waitForTimeout(600);
  await pg.fill('#addr', ''); await pg.type('#addr', USDC, { delay: 15 }); await pg.click('#go');
  await pg.waitForFunction((u) => document.querySelector('.card.token h2')?.textContent.includes('USD'), USDC, { timeout: 60000 });
  await pg.waitForTimeout(300); await scrollTo('.card.token', 70);
  await until('usdc');
  // pnl: back to the wallet (cached), English, gold
  marks.pnl = now();
  await smooth(0); await pg.fill('#addr', ''); await pg.type('#addr', WALLET, { delay: 10 }); await pg.click('#go');
  await pg.waitForSelector('.summary'); await pg.waitForTimeout(300); await scrollTo('.pnl', 300); await pg.waitForTimeout(4500);
  await pg.click('#lang'); await pg.waitForTimeout(2200);
  await pg.selectOption('#cur', 'luong'); await pg.waitForTimeout(500); await scrollTo('.summary', 70);
  await until('pnl');
  // outro: traceability panel
  marks.outro = now();
  await pg.click('#srcbox > summary'); await pg.waitForTimeout(300);
  await smooth(await pg.evaluate(() => document.body.scrollHeight)); await pg.waitForTimeout(5500);
  marks.end = now();
  await ctx.close(); await b.close();
  const vids = fs.readdirSync(__dirname + '/work/rec').filter((f) => f.endsWith('.webm')).map((f) => __dirname + '/work/rec/' + f).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  fs.writeFileSync(__dirname + '/work/marks.json', JSON.stringify({ marks, video: vids[0] }, null, 1));
  console.log(marks, vids[0]);
})();
