import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, isAddress, SOL_MINT, OZT_PER_LUONG } from '../web/core.js';

const healthy = { priceUsd: 1, liquidityUsd: 5e6, marketCapUsd: 2e8, topPool: { createdAt: '2024-01-01T00:00:00Z', buys24h: 500, sells24h: 480, change24h: 1 } };

test('address validation', () => {
  assert.ok(isAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'));
  assert.ok(!isAddress('0xF21fd8155fC38b5dD036B36c311755e4E4460435'));
});
test('native SOL is green', () => assert.equal(assess({ mint: SOL_MINT }).level, 'green'));
test('healthy token is green', () => assert.equal(assess({ mint: 'x', market: healthy, onchain: {}, positionUsd: 100 }).level, 'green'));
test('no market → grey, spammy name → red', () => {
  assert.equal(assess({ mint: 'x', market: null, onchain: {} }).level, 'grey');
  assert.equal(assess({ mint: 'x', market: { name: 'Visit claim-reward.com', symbol: 'GIFT' }, onchain: {} }).level, 'red');
});
test('permanent delegate is always red', () => {
  assert.equal(assess({ mint: 'x', market: healthy, onchain: { permanentDelegate: 'abc' } }).level, 'red');
});
test('position vs liquidity', () => {
  const r = assess({ mint: 'x', market: healthy, onchain: {}, positionUsd: 2e5 });
  assert.equal(r.level, 'yellow'); assert.ok(r.flags.some((f) => f.code === 'position_vs_liquidity'));
  assert.equal(assess({ mint: 'x', market: healthy, onchain: {}, positionUsd: 2e6 }).level, 'red');
});
test('freeze authority: yellow on small tokens, info on $1B+ issuers', () => {
  assert.equal(assess({ mint: 'x', market: healthy, onchain: { freezeAuthority: 'a' } }).level, 'yellow');
  assert.equal(assess({ mint: 'x', market: { ...healthy, marketCapUsd: 5e10 }, onchain: { freezeAuthority: 'a' } }).level, 'green');
});
test('tiny liquidity and concentration', () => {
  assert.equal(assess({ mint: 'x', market: { ...healthy, liquidityUsd: 5000 }, onchain: {} }).level, 'red');
  assert.equal(assess({ mint: 'x', market: healthy, onchain: {}, info: { top10: 85 } }).level, 'red');
});
test('1 lượng is 37.5 g of gold', () => assert.ok(Math.abs(OZT_PER_LUONG - 1.20565) < 1e-4));
