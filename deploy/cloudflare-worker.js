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


const PUBLIC_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
  'https://1rpc.io/sol',
  'https://solana.api.pocket.network',
  'https://endpoints.omniatech.io/v1/sol/mainnet/public',
  'https://solana.leorpc.com/?api_key=FREE',
];
async function solanaRpc(body, env) {
  const list = [env.SOLANA_RPC_URL, ...PUBLIC_RPCS].filter(Boolean);
  const seen = new Set();
  let last = json({ jsonrpc: '2.0', error: { code: 502, message: 'no available Solana RPC' }, id: null }, 502);
  for (const url of list) {
    if (seen.has(url)) continue; seen.add(url);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      const text = await r.text();
      if ([401, 403, 429, 502, 503].includes(r.status)) {
        last = new Response(text, { status: r.status, headers: { 'content-type': 'application/json' } });
        continue;
      }
      let j; try { j = JSON.parse(text); } catch { last = new Response(text, { status: r.status, headers: { 'content-type': 'application/json' } }); continue; }
      const msg = (j.error && (j.error.message || j.error.data || '')) + '';
      if (j.error && /blocked|forbidden|unauthorized|api key|personal token|excluded from account|not available|paid plan|upgrade|missing or invalid|internal json-rpc|too many requests|rate limit|will not serve/i.test(msg)) {
        last = new Response(text, { status: r.status || 200, headers: { 'content-type': 'application/json' } });
        continue;
      }
      return new Response(text, { status: r.status, headers: { 'content-type': 'application/json' } });
    } catch { continue; }
  }
  return last;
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
      const r = await solanaRpc(body, env);
      return cors(req, r);
    }

    return cors(req, json({ ok: true, app: 'vnd-wallet-lens-api' }));
  },
};
