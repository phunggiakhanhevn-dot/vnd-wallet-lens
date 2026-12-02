#!/usr/bin/env node
// Optional local server: serves web/ and proxies CoinGecko so your API key never reaches the browser.
//   cp .env.example .env   # put your key in
//   node server.mjs        # → http://localhost:8787
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = new URL('./web/', import.meta.url).pathname;
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split('\n')) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
const KEY = process.env.COINGECKO_API_KEY || '';
const PLAN = KEY ? (process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro') : 'public';
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const PORT = Number(process.env.PORT || 8787);
const CG_ALLOW = [/^\/onchain\/networks\/solana\//, /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/(balances|pnl)$/, /^\/exchange_rates$/, /^\/simple\/price$/];
const RPC_ALLOW = new Set(['getBalance', 'getTokenAccountsByOwner', 'getMultipleAccounts', 'getAccountInfo']);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.json': 'application/json' };

function upstream(path) {
  if (PLAN === 'pro') return { url: 'https://pro-api.coingecko.com/api/v3' + path, headers: { 'x-cg-pro-api-key': KEY } };
  if (PLAN === 'demo') return { url: 'https://api.coingecko.com/api/v3' + path, headers: { 'x-cg-demo-api-key': KEY } };
  if (path.startsWith('/onchain/')) return { url: 'https://api.geckoterminal.com/api/v2' + path.slice(8), headers: {} };
  return { url: 'https://api.coingecko.com/api/v3' + path, headers: {} };
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/config') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ proxy: true, plan: PLAN, paid: PLAN === 'pro', rpc: RPC, rpcProxy: true })); }
    if (u.pathname.startsWith('/cg/')) {
      if (!CG_ALLOW.some((r) => r.test(u.pathname.slice(3)))) { res.writeHead(403); return res.end('{"error":"path not allowed"}'); }
      const { url, headers } = upstream(u.pathname.slice(3) + u.search);
      const r = await fetch(url, { headers: { accept: 'application/json', ...headers } });
      res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (u.pathname === '/rpc' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      let m; try { m = JSON.parse(body).method; } catch {}
      if (!RPC_ALLOW.has(m)) { res.writeHead(403); return res.end('{"error":"method not allowed"}'); }
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let p = normalize(join(root, u.pathname === '/' ? 'index.html' : u.pathname));
    if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
  } catch (e) { res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e.message || e) })); }
}).listen(PORT, () => console.log(`VND Wallet Lens on http://localhost:${PORT}  (CoinGecko: ${PLAN})`));
