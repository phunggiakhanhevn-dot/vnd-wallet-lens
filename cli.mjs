#!/usr/bin/env node
// VND Wallet Lens CLI: node cli.mjs <wallet-or-token-address> [--json]
// Uses COINGECKO_API_KEY + COINGECKO_PLAN (demo|pro) from .env if present, else the keyless public API.
import { readFileSync, existsSync } from 'node:fs';
import { makeCoinGecko, makeSolana, classify, checkWallet, checkToken, isAddress } from './web/core.js';

if (existsSync(new URL('./.env', import.meta.url))) {
  for (const line of readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const addr = process.argv[2]; const asJson = process.argv.includes('--json');
if (!isAddress(addr)) { console.error('usage: node cli.mjs <solana wallet or token address> [--json]'); process.exit(1); }
const key = process.env.COINGECKO_API_KEY || '';
const mode = key ? (process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro') : 'public';
const cg = makeCoinGecko({ mode, key });
const sol = makeSolana(process.env.SOLANA_RPC_URL || undefined);
const progress = (s, d) => !asJson && console.error(`… ${s} ${d ? JSON.stringify(d) : ''}`);
const c = await classify(sol, addr);
const fmt = (x) => (x == null ? '—' : '$' + (x >= 1 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : x.toPrecision(3)));
if (c.kind === 'token') {
  const r = await checkToken({ cg, sol, mint: addr, progress });
  if (asJson) { await new Promise((ok) => process.stdout.write(JSON.stringify(r, null, 1) + '\n', ok)); process.exit(0); }
  const m = r.row.market;
  console.log(`\n${m?.name || addr} (${m?.symbol || '?'}) → ${r.row.check.level.toUpperCase()}  price ${fmt(m?.priceUsd)}  liquidity ${fmt(m?.liquidityUsd)}`);
  for (const f of r.row.check.flags) console.log(`  [${f.level}] ${f.code} ${JSON.stringify(f.vars)}`);
} else if (c.kind === 'wallet') {
  const r = await checkWallet({ cg, sol, owner: addr, progress });
  if (asJson) { await new Promise((ok) => process.stdout.write(JSON.stringify(r, null, 1) + '\n', ok)); process.exit(0); }
  console.log(`\nWallet ${addr}: total ${fmt(r.totalUsd)} (CoinGecko mode: ${mode})`);
  console.log(`  green ${fmt(r.byLevel.green)} | yellow ${fmt(r.byLevel.yellow)} | red ${fmt(r.byLevel.red)} | unpriced tokens ${r.unpriced}`);
  console.log(`  empty token accounts: ${r.emptyAccounts.length} (rent locked ${r.rentSol.toFixed(5)} SOL ≈ ${fmt(r.rentUsd)})`);
  for (const row of r.rows.slice(0, 40)) {
    console.log(`  ${row.check.level.padEnd(6)} ${(row.market?.symbol || row.onchain?.metadataSymbol || row.mint.slice(0, 6)).toString().slice(0, 12).padEnd(12)} ${String(+row.amount.toPrecision(6)).padStart(16)}  ${fmt(row.valueUsd).padStart(12)}  ${row.check.flags.map((f) => f.code).join(',')}`);
  }
} else console.log(`This address is a program-owned account (owner ${c.owner}), not a wallet or token mint.`);
