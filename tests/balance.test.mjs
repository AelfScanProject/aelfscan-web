import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNode, parseQuery } from '../public/lookup/node.mjs';
import bs58 from 'bs58';
import Long from 'long';
import pb from 'protobufjs/minimal.js';

const owner = '2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP';
const chain = 'tDVV';
const contract = '7RzVGiuVWkvL4VfVHdZfQF2Tri3sgLe9U991bohHFfSRZXuGX';
const addr = (value) => pb.Writer.create().uint32(10).bytes(bs58.decode(value).subarray(0, 32)).finish();
const hex = (writer) => Buffer.from(writer.finish()).toString('hex');
const info = (symbol, d) => hex(pb.Writer.create().uint32(10).string(symbol).uint32(40).int32(d));
const balance = (symbol, amount, address = owner) => {
  const w = pb.Writer.create().uint32(10).string(symbol).uint32(18).bytes(addr(address));
  if (amount) w.uint32(24).int64(Long.fromString(amount));
  return hex(w);
};
function lookup(symbol, metadata, result) {
  const responses = { GetTokenInfo: metadata, GetBalance: result };
  const node = createNode(chain, 'https://example.test', async (url, options) => {
    assert.equal(url, 'https://example.test/api/blockChain/executeTransaction');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const { rawTransaction } = JSON.parse(options.body);
    // Inspect the wire fields independently of the generated browser codecs.
    const tx = pb.Reader.create(Buffer.from(rawTransaction, 'hex'));
    assert.equal(tx.uint32(), 10);
    assert.notDeepEqual([...tx.bytes()], [...addr(owner)]);
    assert.equal(tx.uint32(), 18);
    assert.deepEqual([...tx.bytes()], [...addr(contract)]);
    assert.equal(tx.uint32(), 42);
    const method = tx.string();
    assert.ok(Object.hasOwn(responses, method));
    assert.equal(tx.uint32(), 50);
    const input = pb.Reader.create(tx.bytes());
    assert.equal(tx.uint32(), 80002);
    assert.equal(tx.bytes().length, 65);
    assert.equal(tx.pos, tx.len);
    assert.equal(input.uint32(), 10);
    assert.equal(input.string(), symbol.trim().toUpperCase());
    if (method === 'GetBalance') {
      assert.equal(input.uint32(), 18);
      assert.deepEqual([...input.bytes()], [...addr(owner)]);
    }
    return new Response(responses[method]);
  });
  return node.balance(owner, symbol);
}
test('search preserves Base58 case and recognizes a chain suffix', () => {
  assert.deepEqual(parseQuery(owner), { kind: 'address', value: owner });
  assert.deepEqual(parseQuery('ELF_' + owner + '_tDVV'), { kind: 'address', value: owner, chain });
  assert.throws(() => parseQuery('ELF_' + owner + '_tDVW'));
});
test('the browser reads decimals per token, including zero and int64 above safe integer range', async () => {
  const big = '9223372036854775807';
  assert.equal((await lookup(' usdt ', info('USDT', 6), balance('USDT', big))).display, '9223372036854.775807 USDT');
  assert.equal((await lookup('ELF', info('ELF', 8), balance('ELF', '1'))).display, '0.00000001 ELF');
  assert.equal((await lookup('ELF', info('ELF', 8), balance('ELF'))).display, '0 ELF');
  assert.equal((await lookup('ART-1', '0a054152542d31', balance('ART-1', '12'))).display, '12 ART-1');
  assert.equal((await lookup('ABC', info('ABC', 18), balance('ABC', '100'))).display, '0.0000000000000001 ABC');
});
test('a missing or contradictory precision for a known token must not inflate balances', async () => {
  await assert.rejects(lookup('ELF', '0a03454c46', balance('ELF', '100000000')), /precision/i);
  await assert.rejects(lookup('USDT', info('USDT', 8), balance('USDT', '1234')), /precision/i);
  await assert.rejects(lookup('ABC', info('ABC', 19), balance('ABC', '1234')), /precision/i);
});
test('unavailable metadata, wrong account, malformed response or symbol never become zero', async () => {
  await assert.rejects(lookup('ELF', '', balance('ELF')), /not found/i);
  await assert.rejects(lookup('ELF', info('ELF', -1), balance('ELF')), /precision/i);
  await assert.rejects(lookup('ELF', info('BTC', 8), balance('ELF')), /match/i);
  await assert.rejects(lookup('ELF', info('ELF', 8), balance('ELF', '1', contract)), /match/i);
  await assert.rejects(lookup('ELF', info('ELF', 8), balance('BTC', '1')), /match/i);
  await assert.rejects(lookup('ELF', info('ELF', 8), ''), /invalid/i);
  await assert.rejects(lookup('ELF', info('ELF', 8), balance('ELF', '-1')), /invalid/i);
});
test('invalid symbol or checksum fails before a node call', async () => {
  const node = createNode(chain, 'https://example.test', () => assert.fail('unexpected request'));
  await assert.rejects(node.balance(owner, 'a & b'), /symbol/i);
  await assert.rejects(node.balance(owner.slice(0, -1) + '1', 'ELF'), /address/i);
});
