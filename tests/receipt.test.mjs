import { test } from 'node:test';
import assert from 'node:assert/strict';
import pb from 'protobufjs/minimal.js';
import { summarize, formatAmount } from '../src/maintenance/receipt.mjs';
import { summarize as browserSummary } from '../public/lookup/receipt.mjs';

// AELF transaction f611c89b14cdaec8e92eff592df82281ff219e223461d6b5dc47fe9379da9f54, public receipt fields only.
const tx = {
  Status: 'MINED',
  Transaction: {
    From: '2hUPJZime1UaXm8SYag5bbwQrfGQyTYwgApvRNUSH5H3bZXK7d',
    To: 'JRmBduh4nXWi1aXgdUsj5gJrzeZb2LxmrAbf7W99faZSvoAaE',
    MethodName: 'Transfer',
    Params:
      '{ "to": "2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP", "symbol": "ELF", "amount": "10000000000", "memo": "1797509697625" }',
  },
  Logs: [
    {
      Address: 'JRmBduh4nXWi1aXgdUsj5gJrzeZb2LxmrAbf7W99faZSvoAaE',
      Name: 'Transferred',
      Indexed: [
        'CiIKIN+X0orzpqU2i0uXUGIOjuDFr9ZLe4iPFei7wOIlbnB+',
        'EiIKIPKIAK8PZx8PRMY08oZ0BH1bdhRaqKQK7aPoLDeAPU56',
        'GgNFTEY=',
      ],
      NonIndexed: 'IIDIr6AlKg0xNzk3NTA5Njk3NjI1',
    },
  ],
};
const [transfer] = tx.Logs;
const contract = tx.Transaction.To;
const recipient = '2qp8rwnL7hHgrPdtfTDgiTEYL1CRFhaZ9MzfdKU25stoWa2xaP';
function fee(symbol, amount, payer = false) {
  const bytes = pb.Writer.create().uint32(10).string(symbol).uint32(16).int64(amount).finish();
  const indexed = Buffer.from(transfer.Indexed[1], 'base64');
  indexed[0] = 26;
  return {
    Name: 'TransactionFeeCharged',
    Address: contract,
    Indexed: payer ? [indexed.toString('base64')] : [],
    NonIndexed: Buffer.from(bytes).toString('base64'),
  };
}
test('the real Transfer has one event, distinct recipient and contract, memo and no reported fee', () => {
  const info = summarize(tx, 'AELF');
  assert.deepEqual(info.transfers, [
    { from: tx.Transaction.From, to: recipient, amount: '10000000000', symbol: 'ELF', memo: '1797509697625' },
  ]);
  assert.equal(formatAmount(info.transfers[0], 'AELF'), '100 ELF');
  assert.deepEqual(info.fees, []);
  assert.equal(info.warnings.length, 0);
});
test('TransferFrom and internal transfers use event addresses, even with a different caller', () => {
  for (const method of ['TransferFrom', 'Swap']) {
    const info = summarize(
      {
        ...tx,
        Transaction: { From: recipient, To: method === 'Swap' ? recipient : contract, MethodName: method },
        Logs: [transfer, transfer],
      },
      'AELF',
    );
    assert.equal(info.transfers.length, 2);
    assert.equal(info.transfers[0].from, tx.Transaction.From);
  }
});
test('ignore foreign emitters, wrong chain and failed execution but report failed transaction fees', () => {
  assert.equal(summarize({ ...tx, Logs: [{ ...transfer, Address: recipient }] }, 'AELF').transfers.length, 0);
  assert.equal(summarize(tx, 'tDVV').transfers.length, 0);
  const failed = summarize({ ...tx, Status: 'FAILED', Logs: [transfer, fee('ELF', 2)] }, 'AELF');
  assert.equal(failed.transfers.length, 0);
  assert.equal(failed.fees.length, 1);
});
test('fees are grouped by asset and actual payer, including legacy records and repeated amounts', () => {
  const logs = [
    fee('ELF', 1, true),
    fee('ELF', 1, true),
    fee('ELF', 3),
    fee('USDT', 4, true),
    { ...fee('ELF', 3), Name: 'ResourceTokenCharged' },
  ];
  assert.deepEqual(summarize({ ...tx, Logs: logs }, 'AELF').fees, [
    { symbol: 'ELF', amount: '2', payer: recipient },
    { symbol: 'ELF', amount: '3', payer: null },
    { symbol: 'USDT', amount: '4', payer: recipient },
  ]);
});
test('preserve int64 in real Protobuf payloads in both source and shipped browser code', () => {
  const amount = '9007199254740993';
  const encoded = pb.Writer.create().uint32(32).int64(amount).finish();
  const Logs = [
    { ...transfer, NonIndexed: Buffer.from(encoded).toString('base64') },
    fee('ELF', '9223372036854775807'),
  ];
  for (const decode of [summarize, browserSummary]) {
    const fixedFee = {
      Address: contract,
      Name: 'TransactionFeeCharged',
      Indexed: [],
      NonIndexed: 'CgNFTEYQgYCAgICAgBA=',
    };
    assert.equal(decode({ ...tx, Logs: [fixedFee] }, 'AELF').fees[0].amount, amount);
    const data = decode({ ...tx, Logs }, 'AELF');
    assert.equal(data.transfers[0].amount, amount);
    assert.equal(data.fees[0].amount, '9223372036854775807');
  }
});
test('preserve int64 amounts and never assume ELF precision', () => {
  assert.equal(formatAmount({ symbol: 'ELF', amount: '9223372036854775807' }, 'tDVV'), '92233720368.54775807 ELF');
  assert.equal(formatAmount({ symbol: 'USDT', amount: '1234000' }, 'tDVV'), '1.234 USDT');
  assert.equal(formatAmount({ symbol: 'ABC', amount: '9007199254740993' }, 'tDVV'), '9007199254740993 ABC (raw units)');
});
test('malformed event does not suppress other transfers or produce a fake receipt', () => {
  const info = summarize({ ...tx, Logs: [{ ...transfer, NonIndexed: 'bad' }, transfer] }, 'AELF');
  assert.equal(info.warnings.length, 1);
  assert.equal(info.transfers.length, 1);
  const missing = summarize({ ...tx, Logs: [] }, 'AELF');
  assert.equal(missing.transfers.length, 0);
  assert.equal(missing.requested.to, recipient);
});
