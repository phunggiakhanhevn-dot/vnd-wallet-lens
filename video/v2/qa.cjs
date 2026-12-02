const { chromium } = require('../../tools/pw.cjs');
const crypto = require('crypto');
const B = 'https://vnd-wallet-lens.surge.sh';
function b58(buf){const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=BigInt('0x'+buf.toString('hex'));let s='';while(n>0n){s=A[Number(n%58n)]+s;n/=58n;}for(const b of buf){if(b===0)s='1'+s;else break;}return s;}
const { publicKey } = crypto.generateKeyPairSync('ed25519'); const EMPTY = b58(publicKey.export({format:'der',type:'spki'}).slice(-32));
const cases = [
 ['home', '/?lang=vi&cur=vnd', null],
 ['big', '/?lang=vi&cur=vnd&a=ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG', '.summary'],
 ['wallet', '/?lang=vi&cur=vnd&a=6Y5urCe3W7CEt2PbbAQFhqoXxeZAKMtBHvNsNh2v5G7y', '.summary'],
 ['invalid', '/?lang=vi&cur=vnd&a=hello123', '#err:not([hidden])'],
 ['empty', '/?lang=vi&cur=vnd&a='+EMPTY, '#out .card'],
 ['bonk', '/?lang=vi&cur=vnd&a=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', '.card.token'],
];
const sizes = process.argv[2]==='m' ? [['m',{width:390,height:844},3]] : [['d',{width:1440,height:900},2]];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const [sz, vp, dsf] of sizes) for (const [n,u,sel] of cases) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dsf }); await require('./local.cjs')(ctx); const pg = await ctx.newPage();
    const errs=[]; pg.on('console', m=>{ if(m.type()==='error') errs.push(m.text()); }); pg.on('pageerror', e=>errs.push(String(e)));
    const t0=Date.now(); await pg.goto(B+u);
    if (sel) await pg.waitForSelector(sel,{timeout:180000}).catch(e=>errs.push('TIMEOUT '+sel));
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: `qa_${sz}_${n}.png`, fullPage: true });
    console.log(sz,n,((Date.now()-t0)/1000).toFixed(1)+'s', JSON.stringify(errs).slice(0,400));
    await ctx.close();
  }
  console.log('EMPTY',EMPTY); await b.close();
})();
