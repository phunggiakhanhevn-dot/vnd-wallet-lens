import { T } from './i18n.js';
import { makeCoinGecko, makeSolana, classify, checkWallet, checkToken, whatIf, getTokenInfo, getTopHolder, assess, getTrending, isAddress, DEFAULT_RPC, BROWSER_RPC } from './core.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const store = { get: (k, d) => localStorage.getItem('tg_' + k) ?? d, set: (k, v) => localStorage.setItem('tg_' + k, v) };
let lang = params.get('lang') || store.get('lang', (navigator.language || 'en').startsWith('vi') ? 'vi' : 'en');
let cur = params.get('cur') || store.get('cur', 'vnd');
let last = null; let calls = []; const memo = new Map(); let proxyInfo = null; // memo: address → { at, result } (5-minute in-page cache)
const CURS = ['vnd', 'usd', 'eur', 'gbp', 'jpy', 'krw', 'cny', 'inr', 'idr', 'thb', 'php', 'myr', 'sgd', 'ngn', 'brl', 'try', 'luong', 'xau'];

// {n} inserts a value; {n|one|many} picks the singular or plural word for it
const t = (k, vars = {}) => (T[lang][k] ?? T.en[k] ?? k).replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g, (_, v, one, many) => (Number(vars[v]) === 1 ? one : many)).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function money(usd, opts = {}, c = cur) {
  if (usd == null || !last?.fx) return '—';
  const cur = c; const fx = last.fx[cur] || last.fx.usd; const v = usd * fx.perUsd;
  if (cur === 'luong' || cur === 'xau') return `${v.toLocaleString(lang, { maximumFractionDigits: v < 1 ? 4 : 2 })} ${cur === 'luong' ? 'lượng' : 'oz'}`;
  const small = Math.abs(v) > 0 && Math.abs(v) < 1;
  try { return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', { style: 'currency', currency: cur.toUpperCase(), maximumFractionDigits: opts.notation ? 1 : small ? 6 : cur === 'vnd' || cur === 'idr' || cur === 'krw' || cur === 'jpy' ? 0 : 2, minimumFractionDigits: 0, ...opts }).format(v); }
  catch { return `${v.toFixed(2)} ${cur.toUpperCase()}`; }
}
const alt = (x) => [cur !== 'usd' ? '≈ ' + money(x, {}, 'usd') : '', cur !== 'luong' ? '≈ ' + money(x, {}, 'luong') + (lang === 'vi' ? ' vàng (giá thế giới)' : ' of gold (world price)') : ''].filter(Boolean).join(' · ');
const signed = (x) => (x == null ? '—' : (x >= 0 ? '+' : '−') + money(Math.abs(x)));
const usd = (x) => (x == null ? '—' : '$' + (x >= 1 ? Math.round(x).toLocaleString('en-US') : x.toPrecision(3)));
const amt = (x) => (x >= 1e9 ? (x / 1e9).toLocaleString(lang, { maximumFractionDigits: 2 }) + 'B' : x >= 1e6 ? (x / 1e6).toLocaleString(lang, { maximumFractionDigits: 2 }) + 'M' : x.toLocaleString(lang, { maximumFractionDigits: x < 1 ? 6 : 2 }));

function flagText(f) {
  const v = { ...f.vars };
  if (v.liq != null) v.liq = money(v.liq);
  if (f.code === 'position_vs_liquidity' && f.vars.pct >= 1000) return t('position_x', { x: Math.round(f.vars.pct / 100).toLocaleString(lang), liq: v.liq });
  if (v.pct != null) v.pct = Math.abs(v.pct) >= 10 ? Math.round(v.pct) : (+v.pct).toFixed(1);
  if (v.score != null) v.score = Math.round(v.score);
  const k = (f.code === 'freeze_authority' || f.code === 'mint_authority') && v.big ? f.code + '_big' : f.code;
  return t(k, v);
}
const SRC = { native_sol: 'src_cg', no_market: 'src_cg', spam_name: 'src_chain', permanent_delegate: 'src_chain', non_transferable: 'src_chain', transfer_fee: 'src_chain', transfer_hook: 'src_chain', pausable: 'src_chain', freeze_authority: 'src_chain', mint_authority: 'src_chain' };
const dot = (l) => `<span class="dot ${l}"></span>`;

function applyStatic() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
  $('#addr').placeholder = t('placeholder'); $('#lang').textContent = t('lang');
  $('#cur').innerHTML = CURS.map((c) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${c === 'luong' ? (lang === 'vi' ? 'Vàng (lượng)' : 'Gold (lượng)') : c === 'xau' ? (lang === 'vi' ? 'Vàng (oz)' : 'Gold (oz)') : c.toUpperCase()}</option>`).join('');
}

function settings() {
  const mode = store.get('mode', proxyInfo ? 'proxy' : 'public');
  const key = store.get('key', '');
  const proxyBase = params.get('proxy') || window.VWL?.proxy || '';
  return { mode, key, rpc: store.get('rpc', BROWSER_RPC), proxyBase };
}
function clients() {
  const s = settings(); calls = [];
  const log = (c) => { calls.push(c); renderSources(); };
  const mode = (s.mode === 'demo' || s.mode === 'pro') && !s.key ? 'public' : s.mode;
  const cg = makeCoinGecko({ mode, key: s.key, proxyBase: s.proxyBase, proxyPaid: !!proxyInfo?.paid, proxyPlan: proxyInfo?.plan || 'public', log });
  const rpcUrl = s.mode === 'proxy' && proxyInfo?.rpcProxy ? `${s.proxyBase}/rpc` : s.rpc;
  return { cg, sol: makeSolana(rpcUrl, log) };
}
function renderSources() {
  $('#srcbox').hidden = !calls.length;
  $('#srclist').innerHTML = calls.map((c) => `<li><code>${esc(c.path)}</code> <span class="muted">${c.status} · ${c.at.slice(11, 19)} UTC</span></li>`).join('');
}

function progress(stage, d = {}) { $('#status').hidden = false; $('#stage').textContent = t('stage_' + stage, d); }

async function run(address) {
  address = (address || '').trim();
  $('#err').hidden = true; $('#out').innerHTML = '';
  if (!isAddress(address)) { $('#err').textContent = t('err_addr'); $('#err').hidden = false; return; }
  const q = new URLSearchParams(location.search); q.set('a', address); history.replaceState(null, '', '?' + q);
  $('#addr').value = address; $('#go').disabled = true;
  const { cg, sol } = clients();
  try {
    const hit = memo.get(address);
    if (hit && Date.now() - hit.at < 300000) { last = hit.result; render(); reveal(); return; }
    progress('rpc');
    const c = await classify(sol, address);
    if (c.kind === 'other') throw new Error(t('err_other'));
    last = c.kind === 'token' ? await checkToken({ cg, sol, mint: address, progress }) : await checkWallet({ cg, sol, owner: address, progress });
    last.cg = cg; memo.set(address, { at: Date.now(), result: last });
    render(); reveal();
  } catch (e) {
    if (/Solana RPC/.test(e.message)) { $('#err').textContent = t('err_rpc'); const d = document.createElement('small'); d.textContent = e.message; $('#err').append(d); }
    else $('#err').textContent = e.message;
    $('#err').hidden = false;
  }
  finally { $('#status').hidden = true; $('#go').disabled = false; }
}

// on phones the result starts below the fold: bring it into view
function reveal() { if (innerWidth < 700) setTimeout(() => $('#out').firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }

function render() {
  if (!last) return;
  $('#out').innerHTML = last.kind === 'token' ? renderToken(last.row) : renderWallet(last);
  wire();

}

function renderWallet(r) {
  if (!r.rows.length || (r.rows.length === 1 && r.totalUsd === 0 && !r.emptyAccounts.length)) return `<div class="card">${t('empty')}</div>`;
  const tot = r.totalUsd || 1; const pct = (x) => (100 * x) / tot;
  const bar = ['green', 'yellow', 'red'].map((l) => `<i class="${l}" style="width:${pct(r.byLevel[l]).toFixed(2)}%"></i>`).join('');
  const counts = { green: 0, yellow: 0, red: 0, grey: 0 }; r.rows.forEach((x) => counts[x.check.level]++);
  const paperGap = r.totalUsd > 0 && r.sellableUsd < r.totalUsd * 0.5;
  return `
  <div class="summary card">
    <div class="addrline">${esc(r.owner)} <a href="https://solscan.io/account/${esc(r.owner)}" target="_blank" rel="noopener">↗</a></div>
    <div class="twin">
      <div><div class="label">${t('paper')}</div><div class="big ${paperGap ? 'strike' : ''}">${money(r.totalUsd)}</div><div class="muted small">${alt(r.totalUsd)}</div></div>
      <div><div class="label">${t('sellable')} <span class="tip" title="${esc(t('sellableHelp'))}">?</span></div><div class="big accent">${money(r.sellableUsd)}</div><div class="muted small">${alt(r.sellableUsd)}</div></div>
    </div>
    <p class="help">${esc(t('sellableHelp'))}</p>
    <div class="label">${t('health')}</div>
    <div class="bar">${bar}</div>
    <div class="legend">${dot('green')} ${t('g')} ${counts.green} · ${dot('yellow')} ${t('y')} ${counts.yellow} · ${dot('red')} ${t('r')} ${counts.red} · ${dot('grey')} ${t('grey')} ${counts.grey}</div>
    ${r.pnl ? `<div class="pnl"><span class="label">${t('pnlTitle')}</span> ${t('pnlRealized')} <b class="${r.pnl.realizedUsd >= 0 ? 'up' : 'down'}">${signed(r.pnl.realizedUsd)}</b> · ${t('pnlUnrealized')} <b class="${(r.pnl.unrealizedUsd || 0) >= 0 ? 'up' : 'down'}">${signed(r.pnl.unrealizedUsd)}</b> <span class="muted small">(${t('pnlTokens', { n: r.pnl.tokensTraded })})</span></div>` : ''}
    ${r.unpriced ? `<p class="callout">⚠️ ${t('unpriced', { n: r.unpriced })}</p>` : ''}
    ${r.emptyAccounts.length ? `<p class="callout ok">♻️ ${t('rent', { n: r.emptyAccounts.length, sol: r.rentSol.toFixed(4), fiat: money(r.rentUsd) })}</p>` : ''}
  </div>
  <h2>${t('holdings')} <span class="muted">(${r.rows.length})</span></h2>
  <div class="list">${r.rows.filter((x) => x.check.level !== 'grey').map((x, i) => rowCard(x, i)).join('')}</div>
  ${counts.grey ? `<details class="group"><summary>${dot('grey')} ${t('greyGroup', { n: counts.grey })}</summary><div class="list">${r.rows.filter((x) => x.check.level === 'grey').map((x) => rowCard(x, 99)).join('')}</div></details>` : ''}`;
}

function rowCard(x, i) {
  const m = x.market || {}; const name = m.name || x.onchain?.metadataName || x.mint.slice(0, 4) + '…' + x.mint.slice(-4);
  const sym = m.symbol || x.onchain?.metadataSymbol || '';
  const l = x.check.level;
  const flags = x.check.flags.filter((f) => f.level !== 'info' || x.native || f.code === 'verified' || f.code.endsWith('authority'));
  const canDeep = !x.native && !x.info && m.priceUsd != null;
  return `<details class="row ${l}" ${i < 3 && l !== 'green' ? 'open' : ''}>
    <summary>
      ${m.image ? `<img src="${esc(m.image)}" alt="" loading="lazy">` : `<span class="noimg">${esc((sym || '?').slice(0, 2))}</span>`}
      <span class="nm"><b>${esc(name)}</b> <span class="muted">${esc(sym)}</span><br><span class="muted small">${amt(x.amount)} ${esc(sym)}</span></span>
      <span class="val">${money(x.valueUsd)}${x.sellable === false && x.valueUsd ? `<br><span class="muted small">${t('paperTag')}</span>` : ''}</span>
      <span class="pill ${l}">${t('verdict_' + l)}</span>
    </summary>
    <ul class="flags">${flags.map((f) => `<li>${dot(f.level === 'info' ? 'info' : f.level)} ${esc(flagText(f))} <span class="src">${t(SRC[f.code] || 'src_cg')}</span></li>`).join('') || `<li>${dot('green')} ${t('verdict_green')}</li>`}</ul>
    ${facts(x)}
    ${canDeep ? `<button class="ghost small deep" data-mint="${x.mint}">${t('deep')}</button> <span class="muted small">${t('notChecked')}</span>` : ''}
  </details>`;
}

function facts(x) {
  const m = x.market; if (!m || m.priceUsd == null) return '';
  const p = m.topPool; const age = p?.createdAt ? (Date.now() - Date.parse(p.createdAt)) / 864e5 : null;
  const C = { notation: 'compact' };
  const f = [[t('price'), money(m.priceUsd)], [t('liquidity'), m.liquidityUsd != null ? money(m.liquidityUsd, C) : '—'], [t('vol24'), m.volume24hUsd != null ? money(m.volume24hUsd, C) : '—'],
    [t('mcap'), m.marketCapUsd || m.fdvUsd ? money(m.marketCapUsd || m.fdvUsd, C) : '—']];
  if (age != null) f.push([t('poolAge'), age >= 1 ? t('days', { n: Math.floor(age) }) : t('hours', { n: Math.max(1, Math.round(age * 24)) })]);
  if (x.pnl?.avgBuyUsd) f.push([t('avgBuy'), money(x.pnl.avgBuyUsd)]);
  if (x.pnl?.unrealizedUsd != null) f.push([t('pnlUnrealized'), `<span class="${x.pnl.unrealizedUsd >= 0 ? 'up' : 'down'}">${signed(x.pnl.unrealizedUsd)}</span>`]);
  if (x.info?.holders != null) f.push([t('holders'), x.info.holders.toLocaleString(lang)]);
  if (x.info?.top10 != null) f.push([t('top10'), x.info.top10.toFixed(1) + '%']);
  const links = x.native ? `<a href="https://www.coingecko.com/en/coins/solana" target="_blank" rel="noopener">CoinGecko ↗</a>` :
    `<a href="https://solscan.io/token/${x.mint}" target="_blank" rel="noopener">Solscan ↗</a> ${m.coingeckoId ? `<a href="https://www.coingecko.com/en/coins/${m.coingeckoId}" target="_blank" rel="noopener">CoinGecko ↗</a>` : ''} ${p ? `<a href="https://www.geckoterminal.com/solana/pools/${p.address}" target="_blank" rel="noopener">GeckoTerminal ↗</a>` : ''}`;
  return `<div class="facts">${f.map(([k, v]) => `<div><span class="label">${k}</span><b>${v}</b></div>`).join('')}</div><div class="links small">${links}</div>`;
}

function renderToken(x) {
  const m = x.market || {}; const l = x.check.level;
  return `<div class="card token ${l}">
    <div class="tokhead">${m.image ? `<img src="${esc(m.image)}" alt="">` : ''}<div><div class="label">${t('tokenTitle')}</div><h2>${esc(m.name || x.onchain?.metadataName || x.mint)} <span class="muted">${esc(m.symbol || '')}</span></h2></div>
    <span class="pill big ${l}">${t('verdict_' + l)}</span></div>
    <ul class="flags">${x.check.flags.map((f) => `<li>${dot(f.level === 'info' ? 'info' : f.level)} ${esc(flagText(f))} <span class="src">${t(SRC[f.code] || 'src_cg')}</span></li>`).join('') || `<li>${dot('green')} ${t('verdict_green')}</li>`}</ul>
    ${facts(x)}
    ${m.priceUsd != null ? `<div class="whatif"><label>${t('whatif')} <input id="wi" type="number" min="0" step="any" value="${whatIfDefault()}"> <b>${cur === 'luong' || cur === 'xau' ? cur : cur.toUpperCase()}</b></label><span class="muted small">${t('whatifNote')}</span><div id="wiout"></div></div>` : ''}
  </div>`;
}
const whatIfDefault = () => ({ vnd: 5000000, idr: 3000000, krw: 300000, jpy: 30000, ngn: 300000, inr: 20000, php: 10000, thb: 7000, luong: 0.1, xau: 0.1 }[cur] ?? 200);

function wire() {
  document.querySelectorAll('.deep').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = '…';
    const row = last.rows.find((r) => r.mint === b.dataset.mint);
    row.info = await getTokenInfo(last.cg, row.mint);
    if (last.cg.paid) row.topHolder = await getTopHolder(last.cg, row.mint);
    row.check = assess({ mint: row.mint, onchain: row.onchain, market: row.market, info: row.info, topHolder: row.topHolder, positionUsd: row.valueUsd });
    render();
  }));
  const wi = $('#wi');
  if (wi) {
    const upd = () => {
      const fx = last.fx[cur] || last.fx.usd; const u = Number(wi.value || 0) / fx.perUsd;
      const c = whatIf(last.row, u); const liq = last.row.market.liquidityUsd || 0;
      const share = liq ? (100 * u) / liq : null;
      const pf = c.flags.find((f) => f.code === 'position_vs_liquidity');
      $('#wiout').innerHTML = `<p>${dot(pf ? pf.level : 'green')} ${pf ? esc(flagText(pf)) : (lang === 'vi' ? `Bằng ${share?.toFixed(3)}% thanh khoản (${money(liq, { notation: 'compact' })}): pool đủ sâu cho số tiền này (các rủi ro khác ở trên vẫn còn).` : `That is ${share?.toFixed(3)}% of its liquidity (${money(liq, { notation: 'compact' })}): the pools are deep enough for this size (the other risks above still apply).`)}</p>`;
    };
    wi.addEventListener('input', upd); upd();
  }
}

let trendList = [];
async function loadTrending() {
  const { cg } = clients();
  trendList = await getTrending(cg).catch(() => []);
  renderTrending();
}
function renderTrending() {
  const list = trendList;
  if (!list.length) return;
  const el = $('#trending'); el.hidden = false;
  el.innerHTML = `<span class="label">${t('trending')}</span> ` + list.map((x) => {
    const h = (Date.now() - Date.parse(x.createdAt)) / 36e5;
    return `<a href="#" class="chip" data-ex="${x.mint}">${esc(x.name)} <span class="muted small">${h < 48 ? t('hours', { n: Math.max(1, Math.round(h)) }) : t('days', { n: Math.floor(h / 24) })}</span></a>`;
  }).join('');
  el.querySelectorAll('[data-ex]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); run(a.dataset.ex); }));
}

// ---- UI wiring
$('#f').addEventListener('submit', (e) => { e.preventDefault(); run($('#addr').value); });
document.querySelectorAll('[data-ex]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); run(a.dataset.ex); }));
$('#lang').addEventListener('click', () => { lang = lang === 'vi' ? 'en' : 'vi'; store.set('lang', lang); applyStatic(); renderTrending(); render(); });
$('#cur').addEventListener('change', (e) => { cur = e.target.value; store.set('cur', cur); render(); });
$('#phantom').addEventListener('click', async () => {
  const p = window.phantom?.solana || window.solana;
  if (!p?.isPhantom) { window.open('https://phantom.com/download', '_blank', 'noopener'); return; }
  try { const r = await p.connect(); run(r.publicKey.toString()); } catch (e) { $('#err').textContent = e.message; $('#err').hidden = false; }
});
$('#gear').addEventListener('click', () => { const s = settings(); $('#mode').value = s.mode; $('#key').value = s.key; $('#rpc').value = s.rpc; $('#settings').showModal(); });
$('#save').addEventListener('click', () => { store.set('mode', $('#mode').value); store.set('key', $('#key').value.trim()); store.set('rpc', $('#rpc').value.trim() || BROWSER_RPC); });

(async () => {
  try { const r = await fetch((params.get('proxy') || window.VWL?.proxy || '') + '/api/config'); if (r.ok && (r.headers.get('content-type') || '').includes('json')) proxyInfo = await r.json(); } catch {}
  applyStatic();
  const a = params.get('a'); if (a) run(a);
  loadTrending();
})();
