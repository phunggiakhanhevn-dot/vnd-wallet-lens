// VND Wallet Lens API proxy for Cloudflare Workers (free plan).
// Keeps the CoinGecko Analyst key server-side and gives browsers a CORS-friendly Solana RPC.
// Secrets/vars: COINGECKO_API_KEY (secret), COINGECKO_PLAN, SOLANA_RPC_URL (optional)
const ORIGINS = new Set([
  'https://vnd-wallet-lens.surge.sh',
  'https://latest--vnd-wallet-lens.surge.sh',
]);
const CG_ALLOW = [
  /^\/onchain\/networks\/solana\/tokens\/multi\/[1-9A-HJ-NP-Za-km-z,]{32,2000}$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/info$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/top_holders$/,
  /^\/onchain\/networks\/solana\/trending_pools$/,
  /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/pnl$/,
  /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/balances$/,
  /^\/exchange_rates$/,
  /^\/simple\/price$/,
];
const RPC_ALLOW = new Set(['getBalance', 'getTokenAccountsByOwner', 'getMultipleAccounts', 'getAccountInfo']);
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LIMIT = 90; // combined CG + RPC requests per IP per minute
const WINDOW = 60;
const mem = new Map();

function cors(req, res) {
  const origin = req.headers.get('Origin') || '';
  const h = new Headers(res.headers);
  if (ORIGINS.has(origin)) h.set('access-control-allow-origin', origin);
  h.set('access-control-allow-methods', 'GET,POST,OPTIONS');
  h.set('access-control-allow-headers', 'content-type');
  h.set('vary', 'Origin');
  h.set('access-control-expose-headers', 'x-upstream');
  return new Response(res.body, { status: res.status, headers: h });
}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

function blockedOrigin(req) {
  const origin = req.headers.get('Origin');
  return origin && !ORIGINS.has(origin);
}

async function rateLimited(req) {
  const ip = req.headers.get('CF-Connecting-IP') || req.headers.get('CF-Connecting-IPv6') || 'unknown';
  const bucket = Math.floor(Date.now() / (WINDOW * 1000));
  const key = ip + ':' + bucket;
  const now = Date.now();
  for (const [k, v] of mem) if (now - v.at > WINDOW * 2000) mem.delete(k);
  const cur = mem.get(key) || { n: 0, at: now };
  cur.n += 1; cur.at = now; mem.set(key, cur);
  if (cur.n > LIMIT) return true;
  try {
    const cache = caches.default;
    const ck = new Request('https://vnd-wallet-lens-api.internal/rl/' + key);
    const hit = await cache.match(ck);
    const n = hit ? Number(await hit.text()) + 1 : cur.n;
    await cache.put(ck, new Response(String(n), { headers: { 'cache-control': 'max-age=' + WINDOW } }));
    return n > LIMIT;
  } catch { return cur.n > LIMIT; }
}

function rpcOk(body) {
  if (body.length > 24_000) return false;
  let j;
  try { j = JSON.parse(body); } catch { return false; }
  const calls = Array.isArray(j) ? j : [j];
  if (calls.length === 0 || calls.length > 4) return false;
  for (const c of calls) {
    if (!c || !RPC_ALLOW.has(c.method) || !Array.isArray(c.params)) return false;
    const a = c.params[0];
    if (c.method === 'getBalance' || c.method === 'getAccountInfo') {
      if (typeof a !== 'string' || !ADDR.test(a)) return false;
    } else if (c.method === 'getTokenAccountsByOwner') {
      if (typeof a !== 'string' || !ADDR.test(a)) return false;
    } else if (c.method === 'getMultipleAccounts') {
      if (!Array.isArray(a) || a.length === 0 || a.length > 100 || a.some((x) => typeof x !== 'string' || !ADDR.test(x))) return false;
    }
  }
  return true;
}


// Public RPCs. Indexed scans (getTokenAccountsByOwner) are only served free by api.mainnet-beta,
// which rate-limits per egress IP, so we retry it a few times with jitter. Plain account reads go to
// publicnode first (fast, ~50 ms) to save mainnet-beta's budget for the scans.
const MAINNET = 'https://api.mainnet-beta.solana.com';
const POCKET = 'https://solana.api.pocket.network';
const FAST_RPCS = ['https://solana-rpc.publicnode.com', 'https://solana.api.pocket.network'];
const REFUSE = /blocked|forbidden|unauthorized|api key|personal token|excluded from account|not available|paid plan|upgrade|missing or invalid|internal json-rpc|too many requests|rate limit|will not serve/i;
const RPC_TTL = { getTokenAccountsByOwner: 30, getBalance: 20, getAccountInfo: 60, getMultipleAccounts: 60 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function tryRpc(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const text = await r.text();
    if (!r.ok) return { ok: false, status: r.status, text };
    let j; try { j = JSON.parse(text); } catch { return { ok: false, status: 502, text }; }
    const errs = (Array.isArray(j) ? j : [j]).map((x) => x && x.error).filter(Boolean);
    if (errs.some((e) => REFUSE.test(String(e.message || e.data || '')))) return { ok: false, status: 429, text };
    return { ok: true, status: r.status, text, j };
  } catch (e) { return { ok: false, status: 502, text: JSON.stringify({ jsonrpc: '2.0', error: { code: 502, message: String(e) }, id: null }) }; }
}
// Race a few upstreams and take the first good answer; fall back to slower rounds with jitter.
async function race(urls, body) {
  const tries = urls.map((url) => tryRpc(url, body).then((r) => (r.ok ? { ...r, up: new URL(url).host } : Promise.reject(r))));
  try { return await Promise.any(tries); }
  catch (e) { const errs = e.errors || []; return errs[errs.length - 1] || { ok: false, status: 502, text: '' }; }
}
async function solanaRpc(body, env) {
  const calls = JSON.parse(body); const list1 = Array.isArray(calls) ? calls : [calls];
  const indexed = list1.some((c) => c.method === 'getTokenAccountsByOwner');
  const own = env.SOLANA_RPC_URL ? [env.SOLANA_RPC_URL] : [];
  const rounds = indexed
    ? [[...own, POCKET, POCKET, MAINNET], [POCKET, POCKET, MAINNET], [POCKET, POCKET], [POCKET, POCKET, MAINNET]]
    : [[...own, ...FAST_RPCS, POCKET], [POCKET, POCKET, MAINNET], [POCKET, POCKET]];
  let last = { status: 502, text: JSON.stringify({ jsonrpc: '2.0', error: { code: 502, message: 'no available Solana RPC' }, id: null }) };
  for (let i = 0; i < rounds.length; i++) {
    if (i > 0) await sleep(150 + Math.random() * 250 * i);
    const r = await race(rounds[i], body);
    if (r.ok) return { ok: true, text: r.text, status: r.status, up: r.up, tries: i + 1 };
    last = r;
  }
  return { ok: false, text: last.text || '{}', status: !last.status || last.status === 200 ? 502 : last.status, up: 'none', tries: rounds.length };
}
async function cachedRpc(body, env, ctx) {
  const calls = JSON.parse(body); const one = !Array.isArray(calls) ? calls : null;
  const ttl = one ? RPC_TTL[one.method] : 0;
  let ck = null;
  if (ttl) {
    const key = JSON.stringify([one.method, one.params]);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    ck = new Request('https://vnd-wallet-lens-api.internal/rpc/' + hash);
    const hit = await caches.default.match(ck);
    if (hit) { const j = await hit.json(); j.id = one.id; const res = json(j); res.headers.set('x-upstream', 'cache'); return res; }
  }
  const r = await solanaRpc(body, env);
  if (r.ok && ck) ctx.waitUntil(caches.default.put(ck, new Response(r.text, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + ttl } })));
  return new Response(r.text, { status: r.status, headers: { 'content-type': 'application/json', 'x-upstream': r.up + '#' + r.tries } });
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') {
      if (blockedOrigin(req)) return new Response(null, { status: 403 });
      return cors(req, new Response(null, { status: 204 }));
    }
    const u = new URL(req.url);
    if (u.pathname !== '/api/config' && blockedOrigin(req)) return cors(req, json({ error: 'origin not allowed' }, 403));
    if (u.pathname !== '/api/config' && await rateLimited(req)) return cors(req, json({ error: 'rate limited' }, 429));

    const plan = env.COINGECKO_API_KEY ? (env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro') : 'public';
    if (u.pathname === '/api/config') return cors(req, json({ proxy: true, plan, paid: plan === 'pro', rpcProxy: true }));

    if (u.pathname.startsWith('/cg/') && req.method === 'GET') {
      const path = u.pathname.slice(3);
      if (!CG_ALLOW.some((r) => r.test(path))) return cors(req, json({ error: 'path not allowed' }, 403));
      const cache = caches.default;
      const ck = new Request('https://vnd-wallet-lens-api.internal/cg' + path + u.search);
      const hit = await cache.match(ck);
      if (hit) return cors(req, hit);
      let url, headers = {};
      if (plan === 'pro') { url = 'https://pro-api.coingecko.com/api/v3' + path + u.search; headers['x-cg-pro-api-key'] = env.COINGECKO_API_KEY; }
      else if (plan === 'demo') { url = 'https://api.coingecko.com/api/v3' + path + u.search; headers['x-cg-demo-api-key'] = env.COINGECKO_API_KEY; }
      else url = (path.startsWith('/onchain/') ? 'https://api.geckoterminal.com/api/v2' + path.slice(8) : 'https://api.coingecko.com/api/v3' + path) + u.search;
      const r = await fetch(url, { headers: { accept: 'application/json', ...headers } });
      const out = new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
      if (r.ok) ctx.waitUntil(cache.put(ck, out.clone()));
      return cors(req, out);
    }

    if (u.pathname === '/rpc' && req.method === 'POST') {
      const body = await req.text();
      if (!rpcOk(body)) return cors(req, json({ error: 'method or params not allowed' }, 403));
      const r = await cachedRpc(body, env, ctx);
      return cors(req, r);
    }

    return cors(req, json({ ok: true, app: 'vnd-wallet-lens-api', health: '/api/config' }));
  },
};
