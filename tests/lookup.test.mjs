import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, createNode } from '../public/lookup/node.mjs';

const hash = 'a'.repeat(64),
  id = 'b'.repeat(64);
const status = { ChainId: 'AELF', BestChainHeight: 150, LastIrreversibleBlockHeight: 100 };
const block = {
  BlockHash: hash,
  Header: { ChainId: 'AELF', Height: 95, Time: '2022-07-23T11:30:44Z' },
  Body: { Transactions: [id], TransactionsCount: 1 },
};
const receipt = {
  Status: 'MINED',
  TransactionId: id,
  BlockNumber: 95,
  BlockHash: hash,
  Transaction: { From: 'from', To: 'to', MethodName: 'Transfer' },
};
const missing = { Status: 'NOTEXISTED', TransactionId: hash };
const mock = (...responses) =>
  createNode('AELF', 'https://example.test', async (url, options) => {
    assert.match(
      url,
      /^https:\/\/example.test\/api\/blockChain\/(chainStatus|blockByHeight|block|transactionResult)\b/,
    );
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const response = responses.shift();
    return response instanceof Response ? response : Response.json(response);
  });
test('validate heights and normalize hashes before any request', () => {
  assert.deepEqual(parseQuery(' 95 '), { kind: 'block', value: '95' });
  assert.deepEqual(parseQuery('0x' + id.toUpperCase()), { kind: 'auto', value: id });
  assert.equal(parseQuery('1'.repeat(64)).kind, 'auto');
  for (const bad of ['0', '-2', '1.5', '1e4', '9007199254740992', '/api', '123&x=y', '0xBAD', ''])
    assert.throws(() => parseQuery(bad));
  assert.throws(() => parseQuery('123', 'tx'));
});
test('verify the selected chain and canonical block before marking irreversible', async () => {
  await assert.rejects(mock({ ...status, ChainId: 'tDVV' }).status(), /match/);
  const tx = await mock(receipt, block).lookup(parseQuery(id), status);
  assert.equal(tx.finality, 'Irreversible');
  assert.equal(tx.receipt.Transaction.MethodName, 'Transfer');
  await assert.rejects(mock(receipt, { ...block, BlockHash: id }).lookup(parseQuery(id), status), /match/);
  await assert.rejects(mock({ ...receipt, TransactionId: hash }).lookup(parseQuery(id), status), /match/);
});
test('a block hash can be looked up even when transaction lookup misses', async () => {
  await assert.rejects(
    mock(block).lookup(parseQuery('95'), { ...status, LastIrreversibleBlockHeight: 95, LastIrreversibleBlockHash: id }),
    /match/,
  );
  await assert.rejects(
    mock(receipt, Response.json({ Error: { Code: '20001' } }, { status: 403 })).lookup(parseQuery(id), status),
    /verify/,
  );
  const result = await mock(missing, block, block).lookup(parseQuery(hash), status);
  assert.deepEqual(result.block.Body.Transactions, [id]);
  assert.equal(result.finality, 'Irreversible');
  await assert.rejects(
    mock({ ...block, Header: { ...block.Header, Height: 96 } }).lookup(parseQuery('95'), status),
    /match/,
  );
});
test('failed execution is separate from finality and missing transactions', async () => {
  const failed = await mock({ ...receipt, Status: 'FAILED' }, block).lookup(parseQuery(id), {
    ...status,
    LastIrreversibleBlockHeight: 94,
  });
  assert.equal(failed.finality, 'Awaiting finality');
  assert.equal(failed.receipt.Status, 'FAILED');
  const pending = await mock({ TransactionId: id, Status: 'PENDING' }).lookup(parseQuery(id), status);
  assert.equal(pending.finality, 'Pending');
  await assert.rejects(mock(missing).lookup(parseQuery(hash, 'tx'), status), /not found/i);
  await assert.rejects(
    mock(Response.json({ Error: { Code: '20001' } }, { status: 403 })).lookup(parseQuery('95'), status),
    /not found/i,
  );
  await assert.rejects(mock(new Response('', { status: 429 })).status(), /busy/i);
  await assert.rejects(mock(new Response('', { status: 503 })).status(), /unavailable/i);
});
