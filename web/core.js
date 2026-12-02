// VND Wallet Lens core — shared by the browser app (web/app.js) and the CLI (cli.mjs).
// All market data comes from the CoinGecko API (onchain endpoints = GeckoTerminal data).
// All wallet / mint data comes straight from Solana JSON-RPC. Nothing here signs anything.

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';
// Browser-friendly public RPC (CORS ok) for non-indexed reads; wallet scans need DEFAULT_RPC server-side or a keyed RPC.
export const BROWSER_RPC = 'https://solana.api.pocket.network';
export const OZT_PER_LUONG = 37.5 / 31.1034768; // 1 lượng (tael) = 37.5 g; 1 troy oz = 31.1034768 g

export const isAddress = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test((s || '').trim());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (x) => (x === null || x === undefined || x === '' ? null : Number(x));

// ---------------------------------------------------------------- CoinGecko client
// mode: 'public' (no key: CoinGecko public REST + GeckoTerminal public onchain API — same data family)
//       'demo'   (CoinGecko Demo key, api.coingecko.com)
//       'pro'    (CoinGecko paid / hackathon Analyst key, pro-api.coingecko.com)
//       'proxy'  (local server.mjs adds the key server-side; key never reaches the browser)
export function makeCoinGecko({ mode = 'public', key = '', proxyBase = '', proxyPaid = false, proxyPlan = 'public', log = () => {} } = {}) {
  const plan = mode === 'proxy' ? proxyPlan : mode;
  const gap = plan === 'public' ? 2600 : plan === 'demo' ? 2100 : 130; // stay under rate limits
  let last = 0;
  let chain = Promise.resolve();
  function url(path, query = {}) {
    const q = new URLSearchParams(query);
    let base;
    if (mode === 'proxy') base = `${proxyBase}/cg`;
    else if (mode === 'pro') { base = 'https://pro-api.coingecko.com/api/v3'; q.set('x_cg_pro_api_key', key); }
    else if (mode === 'demo') { base = 'https://api.coingecko.com/api/v3'; q.set('x_cg_demo_api_key', key); }
    else if (path.startsWith('/onchain/')) { base = 'https://api.geckoterminal.com/api/v2'; path = path.slice('/onchain'.length); }
    else base = 'https://api.coingecko.com/api/v3';
    const qs = q.toString();
    return base + path + (qs ? '?' + qs : '');
  }
  // Spacing is enforced between request *starts*; with a key (proxy/pro) requests then run in parallel,
  // so one slow endpoint (e.g. wallet PnL) does not hold up the rest.
  const parallel = plan === 'pro' || mode === 'pro';
  async function slot() {
    const at = Math.max(Date.now(), last + gap); last = at;
    const wait = at - Date.now(); if (wait > 0) await sleep(wait);
  }
  async function get(path, query = {}, { optional = false } = {}) {
    const run = async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        await slot();
        const u = url(path, query);
        let res;
        try { res = await fetch(u, { headers: { accept: 'application/json' } }); }
        // browsers see a 429 without CORS headers as a network error, so back off the same way
        catch (e) { if (attempt < 4) { await sleep((parallel ? 1200 : 5000) * (attempt + 1)); continue; } if (optional) return null; throw e; }
        if (res.status === 429) { await sleep((parallel ? 1500 : 5000) * (attempt + 1)); continue; }
        const safeUrl = u.replace(/(x_cg_(?:pro|demo)_api_key=)[^&]+/, '$1***');
        log({ path, url: safeUrl, status: res.status, at: new Date().toISOString() });
        if (!res.ok) { if (optional) return null; throw new Error(`CoinGecko ${res.status} on ${path}`); }
        return res.json();
      }
      if (optional) return null;
      throw new Error(`CoinGecko rate limit on ${path}`);
    };
    if (parallel) return run();
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  }
  return { mode, get, paid: mode === 'pro' || (mode === 'proxy' && proxyPaid) };
}

// ---------------------------------------------------------------- Solana JSON-RPC (read-only)
export function makeSolana(rpcUrl = DEFAULT_RPC, log = () => {}) {
  let id = 0;
  async function rpc(method, params) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try { res = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }); }
      catch (e) { await sleep(1200 * (attempt + 1)); continue; }
      if (res.status === 429 || res.status === 403 || res.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
      const j = await res.json();
      log({ path: `solana:${method}`, url: rpcUrl, status: res.status, at: new Date().toISOString() });
      if (j.error) throw new Error(`Solana RPC ${method}: ${j.error.message}`);
      return j.result;
    }
    throw new Error(`Solana RPC rate limit on ${method}`);
  }
  return { rpc, url: rpcUrl };
}

// What kind of address is it? wallet, token mint, or something else.
export async function classify(sol, address) {
  const r = await sol.rpc('getAccountInfo', [address, { encoding: 'jsonParsed' }]);
  const v = r.value;
  if (!v) return { kind: 'wallet', empty: true };
  if ((v.owner === TOKEN_PROGRAM || v.owner === TOKEN_2022) && v.data?.parsed?.type === 'mint') return { kind: 'token' };
  if (v.owner === '11111111111111111111111111111111') return { kind: 'wallet' };
  return { kind: 'other', owner: v.owner };
}


// Analyst plan: holdings from CoinGecko when public Solana RPCs refuse wallet scans from cloud IPs.
export async function getHoldingsCg(cg, owner) {
  const rows = []; let page = 1; let native = null;
  for (;;) {
    const j = await cg.get(`/onchain/wallets/${owner}/balances`, { networks: 'solana', page: String(page), per_page: '100' }, { optional: true });
    const a = j?.data?.attributes; if (!a) break;
    for (const b of a.balances || []) {
      const amount = b.balance != null ? Number(b.balance) : (Number(b.balance_raw || 0) / 10 ** (b.decimals || 0));
      if (b.token_type === 'native' || b.address === '11111111111111111111111111111111') {
        native = { solLamports: Math.round(amount * 1e9), priceUsd: num(b.price_usd), change24h: num(b.h24_price_change_percentage) };
        continue;
      }
      if (!amount) continue;
      rows.push({ mint: b.address, amount, decimals: b.decimals, program: TOKEN_PROGRAM, accounts: 1 });
    }
    if ((a.balances || []).length < 100) break;
    page += 1; if (page > 20) break;
  }
  return { solLamports: native?.solLamports ?? 0, tokens: rows, emptyAccounts: [], fromCoinGecko: true, nativePx: native };
}

export async function getHoldings(sol, owner) {
  const [bal, a, b2] = await Promise.all([
    sol.rpc('getBalance', [owner]),
    sol.rpc('getTokenAccountsByOwner', [owner, { programId: TOKEN_PROGRAM }, { encoding: 'jsonParsed' }]),
    sol.rpc('getTokenAccountsByOwner', [owner, { programId: TOKEN_2022 }, { encoding: 'jsonParsed' }]).catch(() => null),
  ]);
  const partial = !b2; const b = b2 || { value: [] };
  const byMint = new Map();
  const empty = [];
  for (const [prog, list] of [[TOKEN_PROGRAM, a.value], [TOKEN_2022, b.value]]) {
    for (const acc of list) {
      const info = acc.account.data.parsed.info;
      const amt = info.tokenAmount;
      if (Number(amt.amount) === 0) { empty.push({ account: acc.pubkey, mint: info.mint, lamports: acc.account.lamports, program: prog }); continue; }
      const cur = byMint.get(info.mint) || { mint: info.mint, amount: 0, decimals: amt.decimals, program: prog, accounts: 0 };
      cur.amount += Number(amt.uiAmountString);
      cur.accounts += 1;
      byMint.set(info.mint, cur);
    }
  }
  return { solLamports: bal.value, tokens: [...byMint.values()], emptyAccounts: empty, partial };
}

// On-chain mint facts: authorities + Token-2022 extensions that matter to a holder.
export async function getMints(sol, mints) {
  const out = {};
  // 50 per call: the most common public RPC limit for getMultipleAccounts
  const chunks = [];
  for (let i = 0; i < mints.length; i += 50) chunks.push(mints.slice(i, i + 50));
  const results = await Promise.all(chunks.map((chunk) => sol.rpc('getMultipleAccounts', [chunk, { encoding: 'jsonParsed' }])));
  chunks.forEach((chunk, ci) => {
    results[ci].value.forEach((v, k) => {
      const m = chunk[k];
      const info = v?.data?.parsed?.info;
      if (!info) { out[m] = null; return; }
      const ext = {};
      for (const e of info.extensions || []) ext[e.extension] = e.state || true;
      out[m] = {
        program: v.owner, decimals: info.decimals, supply: info.supply,
        mintAuthority: info.mintAuthority || null, freezeAuthority: info.freezeAuthority || null,
        permanentDelegate: ext.permanentDelegate?.delegate || null,
        transferFeeBps: ext.transferFeeConfig ? num(ext.transferFeeConfig.newerTransferFee?.transferFeeBasisPoints ?? ext.transferFeeConfig.olderTransferFee?.transferFeeBasisPoints) : null,
        transferHook: ext.transferHook?.programId || null,
        nonTransferable: !!ext.nonTransferable,
        pausable: !!ext.pausableConfig,
        metadataName: ext.tokenMetadata?.name || null, metadataSymbol: ext.tokenMetadata?.symbol || null,
      };
    });
  });
  return out;
}

// ---------------------------------------------------------------- CoinGecko data
export async function getFx(cg) {
  const j = await cg.get('/exchange_rates');
  const r = j.rates; const usd = r.usd.value;
  const fx = {};
  for (const [k, v] of Object.entries(r)) if (v.type === 'fiat' || k === 'xau') fx[k] = { perUsd: v.value / usd, name: v.name, unit: v.unit };
  fx.luong = { perUsd: fx.xau.perUsd / OZT_PER_LUONG, name: 'Gold (lượng, world price)', unit: 'lượng' };
  return fx;
}

export async function getMarkets(cg, mints) {
  const out = {};
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    const j = await cg.get(`/onchain/networks/solana/tokens/multi/${chunk.join(',')}`, { include: 'top_pools' }, { optional: true });
    if (!j) continue;
    const pools = Object.fromEntries((j.included || []).filter((x) => x.type === 'pool').map((p) => [p.id, p]));
    for (const t of j.data || []) {
      const a = t.attributes;
      const topIds = (t.relationships?.top_pools?.data || []).map((d) => d.id);
      const top = topIds.map((id) => pools[id]).filter(Boolean).sort((x, y) => (num(y.attributes.reserve_in_usd) || 0) - (num(x.attributes.reserve_in_usd) || 0))[0];
      const pa = top?.attributes;
      out[a.address] = {
        name: a.name, symbol: a.symbol, image: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
        coingeckoId: a.coingecko_coin_id, priceUsd: num(a.price_usd), liquidityUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num(a.volume_usd?.h24), marketCapUsd: num(a.market_cap_usd), fdvUsd: num(a.fdv_usd),
        topPool: pa ? { address: pa.address, name: pa.name, dex: top.relationships?.dex?.data?.id, createdAt: pa.pool_created_at,
          reserveUsd: num(pa.reserve_in_usd), change24h: num(pa.price_change_percentage?.h24),
          buys24h: pa.transactions?.h24?.buys ?? null, sells24h: pa.transactions?.h24?.sells ?? null,
          buyers24h: pa.transactions?.h24?.buyers ?? null, sellers24h: pa.transactions?.h24?.sellers ?? null } : null,
      };
    }
  }
  return out;
}

export async function getTokenInfo(cg, mint) {
  const j = await cg.get(`/onchain/networks/solana/tokens/${mint}/info`, {}, { optional: true });
  const a = j?.data?.attributes; if (!a) return null;
  return { gtScore: num(a.gt_score), gtVerified: !!a.gt_verified, holders: a.holders?.count ?? null,
    top10: num(a.holders?.distribution_percentage?.top_10), isHoneypot: a.is_honeypot, mintAuthority: a.mint_authority,
    freezeAuthority: a.freeze_authority, websites: a.websites || [], twitter: a.twitter_handle, categories: a.categories || [],
    devHoldingPct: num(a.developer_holding_percentage) };
}

// Analyst plan and above only — silently skipped without a paid key.
export async function getTopHolder(cg, mint) {
  const j = await cg.get(`/onchain/networks/solana/tokens/${mint}/top_holders`, { holders: '5' }, { optional: true });
  const h = j?.data?.attributes?.holders; if (!h?.length) return null;
  return { pct: num(h[0].percentage), label: h[0].label, address: h[0].address, top5: h.reduce((s, x) => s + (num(x.percentage) || 0), 0) };
}

// Analyst plan and above: realized/unrealized PnL per token for a wallet (CoinGecko onchain wallets).
export async function getWalletPnl(cg, owner) {
  const j = await cg.get(`/onchain/wallets/${owner}/pnl`, { networks: 'solana', sort: 'unrealized_pnl_usd_desc', per_page: '300' }, { optional: true });
  const a = j?.data?.attributes; if (!a) return null;
  const byMint = {};
  for (const t of a.token_stats || []) byMint[t.address] = { realizedUsd: num(t.realized_pnl_usd), unrealizedUsd: num(t.unrealized_pnl_usd),
    avgBuyUsd: num(t.average_buy_price_usd), buys: t.total_buy_count, sells: t.total_sell_count, boughtUsd: num(t.total_buy_usd), soldUsd: num(t.total_sell_usd) };
  return { realizedUsd: num(a.total_realized_pnl_usd), unrealizedUsd: num(a.total_unrealized_pnl_usd), tokensTraded: a.total_tokens, byMint };
}

export async function getSolPrice(cg) {
  const j = await cg.get('/simple/price', { ids: 'solana', vs_currencies: 'usd', include_24hr_change: 'true' });
  return { usd: j.solana.usd, change24h: j.solana.usd_24h_change };
}

// ---------------------------------------------------------------- Plain-language checks
const SPAM_RE = /(https?:|www\.|\.com|\.io|\.xyz|\.net|claim|airdrop|reward|visit|voucher|gift|bonus|\$\s?\d)/i;
const DAY = 86400000;

// Returns { level: 'green'|'yellow'|'red'|'grey', flags: [{level, code, vars}] }
export function assess({ mint, onchain, market, info, topHolder, positionUsd = null, now = Date.now() }) {
  const flags = [];
  const add = (level, code, vars = {}) => flags.push({ level, code, vars });
  const name = `${market?.name || onchain?.metadataName || ''} ${market?.symbol || onchain?.metadataSymbol || ''}`;
  const big = (market?.marketCapUsd || market?.fdvUsd || 0) >= 1e9;
  if (mint === SOL_MINT) return { level: 'green', flags: [{ level: 'info', code: 'native_sol', vars: {} }] };
  if (!market || market.priceUsd == null) {
    if (SPAM_RE.test(name)) add('red', 'spam_name', { name: name.trim() });
    add('grey', 'no_market', {});
  }
  if (onchain?.permanentDelegate) add('red', 'permanent_delegate', { who: onchain.permanentDelegate });
  if (onchain?.nonTransferable) add('info', 'non_transferable', {});
  if (onchain?.transferFeeBps) add(onchain.transferFeeBps >= 500 ? 'red' : 'yellow', 'transfer_fee', { pct: onchain.transferFeeBps / 100 });
  if (onchain?.transferHook) add('yellow', 'transfer_hook', { program: onchain.transferHook });
  if (onchain?.pausable) add('yellow', 'pausable', {});
  if (onchain?.freezeAuthority) add(big ? 'info' : 'yellow', 'freeze_authority', { big });
  if (onchain?.mintAuthority) add(big ? 'info' : 'yellow', 'mint_authority', { big });
  if (info?.isHoneypot === 'yes') add('red', 'honeypot', {});
  if (market && market.priceUsd != null) {
    const liq = market.liquidityUsd ?? 0;
    if (liq < 10000) add('red', 'liquidity_tiny', { liq });
    else if (liq < 100000) add('yellow', 'liquidity_low', { liq });
    if (positionUsd != null && liq > 0 && positionUsd / liq > 0.02) add(positionUsd / liq > 0.2 ? 'red' : 'yellow', 'position_vs_liquidity', { pct: (100 * positionUsd) / liq, liq });
    const p = market.topPool;
    if (p?.createdAt) {
      const ageDays = (now - Date.parse(p.createdAt)) / DAY;
      // a young *top* pool on a large token is usually just a migration; only flag small tokens
      if (ageDays < 3 && !big) add('yellow', 'pool_new', { hours: Math.max(1, Math.round(ageDays * 24)) });
    }
    if (!big && p && p.sells24h != null && p.buys24h != null && p.sells24h + p.buys24h >= 30 && p.sells24h > 2 * p.buys24h)
      add('yellow', 'sell_pressure', { sells: p.sells24h, buys: p.buys24h });
    if (!big && p?.change24h != null && p.change24h <= -30) add('yellow', 'price_drop', { pct: p.change24h });
  }
  if (info?.top10 != null && !big) {
    if (info.top10 >= 80) add('red', 'concentration', { pct: info.top10 });
    else if (info.top10 >= 50) add('yellow', 'concentration', { pct: info.top10 });
  }
  if (topHolder?.pct != null && topHolder.pct >= 20 && !big) add('yellow', 'top_holder', { pct: topHolder.pct, label: topHolder.label });
  if (info?.gtScore != null && info.gtScore < 30) add('yellow', 'low_score', { score: info.gtScore });
  if (info?.gtVerified) add('info', 'verified', {});
  const priced = market?.priceUsd != null;
  const level = flags.some((f) => f.level === 'red') ? 'red' : !priced ? 'grey' : flags.some((f) => f.level === 'yellow') ? 'yellow' : 'green';
  return { level, flags };
}

// ---------------------------------------------------------------- Orchestration
// progress(stage, detail) lets the UI show what's happening.
export async function checkWallet({ cg, sol, owner, maxInfo = 12, progress = () => {} }) {
  progress('rpc');
  const pnlP = cg.paid ? getWalletPnl(cg, owner).catch(() => null) : Promise.resolve(null);
  let h;
  try {
    h = await getHoldings(sol, owner);
    if (h.partial && cg.paid) {
      const c = await getHoldingsCg(cg, owner).catch(() => null);
      const have = new Set(h.tokens.map((t) => t.mint));
      for (const t of c?.tokens || []) if (!have.has(t.mint)) h.tokens.push({ ...t, program: TOKEN_2022 });
    }
  }
  catch (e) {
    if (!cg.paid) throw e;
    progress('rpc', { n: 0 });
    h = await getHoldingsCg(cg, owner);
    if (!h.tokens.length && !h.solLamports) throw e;
  }
  const mints = h.tokens.map((t) => t.mint);
  progress('mints', { n: mints.length });
  const [onchain, fx, solPx] = await Promise.all([getMints(sol, mints), getFx(cg), getSolPrice(cg)]);
  progress('markets', { n: mints.length });
  const markets = await getMarkets(cg, mints);
  const rows = h.tokens.map((t) => {
    const m = markets[t.mint];
    return { ...t, market: m || null, onchain: onchain[t.mint] || null, valueUsd: m?.priceUsd != null ? t.amount * m.priceUsd : null };
  });
  rows.push({ mint: SOL_MINT, amount: h.solLamports / 1e9, decimals: 9, native: true,
    market: { name: 'Solana', symbol: 'SOL', priceUsd: solPx.usd, liquidityUsd: null, coingeckoId: 'solana', change24h: solPx.change24h,
      image: 'https://coin-images.coingecko.com/coins/images/4128/small/solana.png' },
    onchain: null, valueUsd: (h.solLamports / 1e9) * solPx.usd });
  rows.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  // deeper per-token checks for the biggest priced holdings (rate-limit friendly)
  let pnl = null;
  if (cg.paid) { progress('pnl'); pnl = await pnlP; if (pnl) for (const r of rows) r.pnl = pnl.byMint[r.native ? '11111111111111111111111111111111' : r.mint] || null; }
  const deep = rows.filter((r) => !r.native && r.valueUsd != null).slice(0, maxInfo);
  let i = 0;
  if (cg.paid) {
    progress('info', { i: 0, n: deep.length, symbol: deep.map((r) => r.market?.symbol).filter(Boolean).slice(0, 3).join(', ') });
    await Promise.all(deep.map(async (r) => {
      [r.info, r.topHolder] = await Promise.all([getTokenInfo(cg, r.mint), getTopHolder(cg, r.mint)]);
      progress('info', { i: ++i, n: deep.length, symbol: r.market?.symbol });
    }));
  } else for (const r of deep) {
    progress('info', { i: ++i, n: deep.length, symbol: r.market?.symbol });
    r.info = await getTokenInfo(cg, r.mint);
  }
  for (const r of rows) r.check = assess({ mint: r.mint, onchain: r.onchain, market: r.market, info: r.info, topHolder: r.topHolder, positionUsd: r.valueUsd });
  const totalUsd = rows.reduce((s, r) => s + (r.valueUsd || 0), 0);
  const byLevel = { green: 0, yellow: 0, red: 0, grey: 0 };
  for (const r of rows) byLevel[r.check.level] += r.valueUsd || 0;
  // "Realistically sellable": value held in tokens deep enough to exit without crushing the price
  // (SOL, or liquidity >= $100k and the position <= 2% of that liquidity). Everything else is paper value.
  const sellable = (r) => r.native || (r.valueUsd != null && (r.market?.liquidityUsd ?? 0) >= 100000 && r.valueUsd / r.market.liquidityUsd <= 0.02);
  const sellableUsd = rows.filter(sellable).reduce((s, r) => s + (r.valueUsd || 0), 0);
  for (const r of rows) r.sellable = sellable(r);
  const rentLamports = h.emptyAccounts.reduce((s, e) => s + e.lamports, 0);
  const unpriced = rows.filter((r) => r.valueUsd == null).length;
  return { kind: 'wallet', owner, rows, fx, solPx, totalUsd, sellableUsd, pnl: pnl && { realizedUsd: pnl.realizedUsd, unrealizedUsd: pnl.unrealizedUsd, tokensTraded: pnl.tokensTraded }, byLevel, emptyAccounts: h.emptyAccounts, rentSol: rentLamports / 1e9,
    rentUsd: (rentLamports / 1e9) * solPx.usd, unpriced, deepChecked: deep.length, at: new Date().toISOString() };
}

export async function checkToken({ cg, sol, mint, progress = () => {} }) {
  progress('mints', { n: 1 });
  const [onchain, fx] = await Promise.all([getMints(sol, [mint]), getFx(cg)]);
  progress('markets', { n: 1 });
  const [markets, info, topHolder] = await Promise.all([getMarkets(cg, [mint]), getTokenInfo(cg, mint), cg.paid ? getTopHolder(cg, mint) : null]);
  const market = markets[mint] || null;
  const row = { mint, market, onchain: onchain[mint], info, topHolder };
  row.check = assess({ mint, onchain: row.onchain, market, info, topHolder });
  return { kind: 'token', row, fx, at: new Date().toISOString() };
}

// Re-assess a token for a hypothetical buy size (USD) — "what if I put X in?"
export function whatIf(row, usd) {
  return assess({ mint: row.mint, onchain: row.onchain, market: row.market, info: row.info, topHolder: row.topHolder, positionUsd: usd });
}

// Trending Solana pools right now (CoinGecko onchain) → unique base tokens, for "check before you buy".
export async function getTrending(cg, n = 8) {
  const j = await cg.get('/onchain/networks/solana/trending_pools', { duration: '1h' }, { optional: true });
  const seen = new Set(); const out = [];
  for (const p of j?.data || []) {
    const id = p.relationships?.base_token?.data?.id || ''; const mint = id.replace(/^solana_/, '');
    if (!mint || seen.has(mint) || mint === SOL_MINT) continue; seen.add(mint);
    const a = p.attributes;
    out.push({ mint, name: a.name.split(' / ')[0], createdAt: a.pool_created_at, change1h: num(a.price_change_percentage?.h1), reserveUsd: num(a.reserve_in_usd) });
    if (out.length >= n) break;
  }
  return out;
}
