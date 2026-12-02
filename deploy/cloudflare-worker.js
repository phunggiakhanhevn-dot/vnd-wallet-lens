// VND Wallet Lens API proxy for Cloudflare Workers (free plan is enough).
// Keeps the CoinGecko key server-side and gives browsers a CORS-friendly Solana RPC.
// Secrets/vars: COINGECKO_API_KEY (secret), COINGECKO_PLAN = pro|demo, SOLANA_RPC_URL (optional), ALLOWED_ORIGIN (optional)
const CG_ALLOW = [/^\/onchain\/networks\/solana\//, /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/(balances|pnl)$/, /^\/exchange_rates$/, /^\/simple\/price$/];
const RPC_ALLOW = new Set(['getBalance', 'getTokenAccountsByOwner', 'getMultipleAccounts', 'getAccountInfo']);

function cors(env, res) {
  const h = new Headers(res.headers);
  h.set('access-control-allow-origin', env.ALLOWED_ORIGIN || '*');
  h.set('access-control-allow-methods', 'GET,POST,OPTIONS'); h.set('access-control-allow-headers', 'content-type');
  return new Response(res.body, { status: res.status, headers: h });
}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return cors(env, new Response(null, { status: 204 }));
    const u = new URL(req.url);
    const plan = env.COINGECKO_API_KEY ? (env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro') : 'public';
    if (u.pathname === '/api/config') return cors(env, json({ proxy: true, plan, paid: plan === 'pro', rpcProxy: true }));
    if (u.pathname.startsWith('/cg/') && req.method === 'GET') {
      const path = u.pathname.slice(3);
      if (!CG_ALLOW.some((r) => r.test(path))) return cors(env, json({ error: 'path not allowed' }, 403));
      const cache = caches.default; const ck = new Request(u.toString());
      const hit = await cache.match(ck); if (hit) return cors(env, hit);
      let url, headers = {};
      if (plan === 'pro') { url = 'https://pro-api.coingecko.com/api/v3' + path + u.search; headers['x-cg-pro-api-key'] = env.COINGECKO_API_KEY; }
      else if (plan === 'demo') { url = 'https://api.coingecko.com/api/v3' + path + u.search; headers['x-cg-demo-api-key'] = env.COINGECKO_API_KEY; }
      else url = (path.startsWith('/onchain/') ? 'https://api.geckoterminal.com/api/v2' + path.slice(8) : 'https://api.coingecko.com/api/v3' + path) + u.search;
      const r = await fetch(url, { headers: { accept: 'application/json', ...headers } });
      const out = new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
      if (r.ok) ctx.waitUntil(cache.put(ck, out.clone()));
      return cors(env, out);
    }
    if (u.pathname === '/rpc' && req.method === 'POST') {
      const body = await req.text(); let m;
      try { m = JSON.parse(body).method; } catch { return cors(env, json({ error: 'bad json' }, 400)); }
      if (!RPC_ALLOW.has(m)) return cors(env, json({ error: 'method not allowed' }, 403));
      const r = await fetch(env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      return cors(env, new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } }));
    }
    return cors(env, json({ ok: true, app: 'vnd-wallet-lens-api' }));
  },
};
