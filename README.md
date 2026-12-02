# VND Wallet Lens

**Your Solana wallet in đồng, gold and plain words.**

[**▶ Try it live: vnd-wallet-lens.surge.sh**](https://vnd-wallet-lens.surge.sh) · [Demo video (2 min)](https://vnd-wallet-lens.surge.sh/demo.mp4) · Data by [CoinGecko API](https://www.coingecko.com/en/api) · Built on Solana

![VND Wallet Lens: a wallet that trackers value at ₫2.26 trillion, of which about ₫13 thousand is realistically sellable](screenshots/00-hero.png)

![The 7-second version: paper value vs. what you could really sell](docs/demo.gif)

Paste any Solana wallet or token address. VND Wallet Lens reads the wallet straight from Solana, checks every token against CoinGecko market data, and tells you in plain Vietnamese or English:

- **What you really hold**, priced in VND (or USD, EUR, PHP, NGN, IDR… or *lượng* of gold).
- **What you could actually sell.** Wallet trackers multiply your balance by the last price. If a token has only a few thousand dollars in its pools, that number is fiction. VND Wallet Lens shows the *paper value* next to the *realistically sellable* value.
- **Why a token is risky**, one sentence per reason, each tagged with where the fact came from (Solana on-chain or CoinGecko API). It checks mint/freeze authority, Token-2022 traps (permanent delegate, transfer fees, transfer hooks, pausable), liquidity, your position size against liquidity, pool age, sell pressure, holder concentration, honeypot flags and trust score.
- **Spam airdrops**: tokens with no market at all, and ones whose names look like ads ("visit … to claim"), are grouped and flagged so a newcomer never clicks them.
- **Rent you can get back**: empty token accounts and the exact SOL they lock up, read from chain.
- **Check before you buy**: paste a token, or tap a token that is trending on Solana right now, type how much you want to spend in VND, and see how big that is next to its liquidity.

Built for people who are new to crypto. In Vietnam many people now get "free" tokens in their wallets, or a link from a friend in a chat group, and can't tell a real coin from a trap. No wallet connection or signature is needed. The optional Phantom button only reads your public address.

> **Live:** https://vnd-wallet-lens.surge.sh · **Demo video (2 min):** https://vnd-wallet-lens.surge.sh/demo.mp4 (also in [Releases](https://github.com/phunggiakhanhevn-dot/vnd-wallet-lens/releases))
> Built from scratch for the Long Tail hackathon (Coingecko API × Superteam, Dec 2026). All code was written from 1 Dec 2026.

**Try these in 10 seconds** (all public addresses, no wallet needed):

| What you'll see | Paste this |
|---|---|
| A wallet "worth" ₫2.26 trillion on paper with almost nothing sellable, 345 no-market airdrops | `ERo5RiMfU5GcuWwmikUr6ZpcCGy79nmMrpmTak6DmDQG` |
| Token-2022 traps (permanent delegate, pausable, freeze) + wallet profit & loss | `6Y5urCe3W7CEt2PbbAQFhqoXxeZAKMtBHvNsNh2v5G7y` |
| 151 empty token accounts holding ~0.29 SOL you can take back | `5MfuqNSawthUL1qdJJTN8DauQvJYSUkuuZuySXuVc6Tz` |
| Why "issuer can freeze" is normal for USDC | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |

Or tap any token under **Trending on Solana now** to check it before you buy. (Live data: numbers change with the market.)

| Paper value vs. really sellable | Check before you buy |
|---|---|
| ![wallet](screenshots/02-wallet.png) | ![new token](screenshots/03-token-new.png) |
| **Token-2022 traps + your profit & loss** | **SOL you can take back (rent)** |
| ![token-2022](screenshots/06-token2022-pnl.png) | ![rent](screenshots/05-rent.png) |
| **USDC: context, not alarm** | **In Vietnamese, on any phone** |
| ![usdc](screenshots/04-usdc.png) | <img src="screenshots/07-phone-vi.png" width="300" alt="phone, Vietnamese"> |

## Run it

Needs Node 18+ and no dependencies.

```bash
git clone https://github.com/phunggiakhanhevn-dot/vnd-wallet-lens && cd vnd-wallet-lens
cp .env.example .env          # paste your CoinGecko API key (optional, see below)
node server.mjs               # → http://localhost:8787
```

- **With a key** (recommended): put `COINGECKO_API_KEY` in `.env`, with `COINGECKO_PLAN=pro` for a paid or hackathon Analyst key, or `demo` for a free Demo key. The local server proxies CoinGecko, so the key never reaches the browser. With a paid key the app also reads **Top Token Holders** (biggest single holder %).
- **Without a key**: it still works. It falls back to CoinGecko's public REST endpoints and the public GeckoTerminal endpoints, which serve the same on-chain data family. It is rate-limited, so a big wallet takes a minute.
- **Hosted static site**: the live demo on Surge talks to a small Cloudflare Worker (`https://vnd-wallet-lens-api.vndatatools.workers.dev`, source in `deploy/cloudflare-worker.js`). The worker keeps the CoinGecko key server-side, allow-lists only the endpoints this app uses, rate-limits by IP (90 requests/minute), caches CoinGecko responses for 60 s, and proxies read-only Solana RPC (`getBalance`, `getTokenAccountsByOwner`, `getMultipleAccounts`, `getAccountInfo`). It races several free public RPCs and takes the first good answer (indexed wallet scans go to the ones that serve them), retries with jitter, and caches results for 20–60 s, so a typical wallet check finishes in a few seconds. If the Token-2022 scan is refused, the app fills it in from CoinGecko `/onchain/wallets/{address}/balances`; if every RPC refuses, holdings come entirely from that endpoint.
- **Static hosting**: `web/` is plain HTML + ES modules with no build step. Serve it anywhere. In the ⚙ settings a user can paste their own key; it is stored only in their browser's localStorage.

CLI (the same engine, handy for judges and scripts):

```bash
node cli.mjs DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263     # token check (BONK)
node cli.mjs <any wallet address>                             # wallet check
node cli.mjs <address> --json                                 # full machine-readable result
npm test                                                      # rule tests
```

## How Coingecko API is used

CoinGecko data drives every verdict and every number in local currency.

| What the user sees | Endpoint |
|---|---|
| Price, liquidity (total reserve), 24h volume, market cap/FDV and the token's main pool for up to 30 tokens per call | `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` |
| Pool age, 24h buys vs sells, 24h price change (from the included top pools) | same call |
| Holder count, top-10 concentration, honeypot flag, GeckoTerminal trust score, verified info | `GET /onchain/networks/solana/tokens/{address}/info` |
| Wallet profit & loss: realized, unrealized, average buy price per token (Analyst plan and above) | `GET /onchain/wallets/{address}/pnl?networks=solana` |
| Biggest single holder % (Analyst plan and above) | `GET /onchain/networks/solana/tokens/{address}/top_holders` |
| "Trending on Solana now · check before you buy" | `GET /onchain/networks/solana/trending_pools?duration=1h` |
| VND / 60+ fiat currencies and gold (XAU → lượng) conversion | `GET /exchange_rates` |
| SOL price | `GET /simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true` |

The "Every number on this page came from these calls" panel at the bottom of the app lists each request with its time, so every figure can be traced. Gold in *lượng* uses CoinGecko's XAU (troy ounce) rate × 37.5 g/31.1035 g. That is the **world** gold price, not the Vietnamese SJC bar price, and the app says so.

Code: [`web/core.js`](web/core.js) (`makeCoinGecko`, `getMarkets`, `getTokenInfo`, `getTopHolder`, `getTrending`, `getFx`).

## How Solana is used

- **Wallet contents from chain**: `getBalance` plus `getTokenAccountsByOwner` for both the SPL Token and Token-2022 programs (jsonParsed), aggregated by mint. Empty token accounts and their exact rent lamports are read here too.
- **Token rules from chain**: `getMultipleAccounts` on every mint reads mint authority and freeze authority, plus Token-2022 extensions that can hurt a holder: `permanentDelegate`, `transferFeeConfig`, `transferHook`, `pausableConfig` and `nonTransferable`. These on-chain facts are checked independently of the market data.
- **Address type detection**: `getAccountInfo` decides whether the pasted address is a wallet or a token mint, so there is one box for both.
- **Phantom (optional, read-only)**: `window.phantom.solana.connect()` is used only to read the public key. The app never requests a signature or a transaction.
- Default RPC: `https://api.mainnet-beta.solana.com`; set your own with `SOLANA_RPC_URL` or in ⚙ settings.

## How the verdict works

Each token gets 🟢 *Looks OK*, 🟡 *Be careful*, 🔴 *High risk* or ⚪ *No market*. The rules are plain thresholds you can read in `assess()` in `web/core.js`. Examples: liquidity under $10k is red; your position over 2% of liquidity is yellow and over 20% is red; top-10 holders over 80% is red; a permanent delegate is always red. For issuers with a market cap of $1B or more (USDC and similar), mint and freeze authority are shown as information rather than warnings, and the text explains why.

"Realistically sellable" = SOL + tokens with at least $100k of liquidity where your position is at most 2% of it. It is a rule of thumb, not a quote.

## Attribution

Price data by [CoinGecko](https://www.coingecko.com/en/api). On-chain data powered by [GeckoTerminal](https://www.geckoterminal.com). Attribution is shown in the app footer and next to every fact ("CoinGecko API" or "Solana on-chain" tags). This project is not affiliated with or endorsed by CoinGecko.

## Project layout

```
web/index.html, app.js, style.css, i18n.js   static app (EN + VI)
web/core.js                                   engine: CoinGecko client, Solana RPC, rules (browser + Node)
server.mjs                                    optional local server: static files + key-hiding proxy
cli.mjs                                       command-line checker
deploy/cloudflare-worker.js                   hosted API proxy (key stays server-side, endpoint allow-list, RPC racing + cache)
test/                                         rule tests (node --test)
video/v2/                                     how the demo video is made from real screenshots of the live app
```

Information only, not financial advice. MIT licence. Made by VN Data Tools.

The app ships a subset of the [Inter](https://github.com/rsms/inter) typeface (SIL Open Font License 1.1, see `web/inter-LICENSE.txt`) so Vietnamese diacritics render the same on every device.
