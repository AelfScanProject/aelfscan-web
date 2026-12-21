import { Buffer } from 'buffer';
import bs58 from 'bs58';
import Long from 'long';
import protobuf from 'protobufjs/minimal.js';
import { sha256 } from '@noble/hashes/sha256';
import events from './events.cjs';
import { tokens } from './tokens.mjs';

// Browser bundles cannot rely on protobufjs discovering optional dependencies at runtime.
protobuf.util.Long = Long;
protobuf.configure();

function address(field) {
  if (field?.value?.length !== 32) throw new Error('Invalid address');
  const bytes = field.value;
  const checksum = sha256(sha256(bytes)).subarray(0, 4);
  return bs58.encode(Buffer.concat([bytes, checksum]));
}

function decode(log) {
  const chunks = [...(log.Indexed ?? []), log.NonIndexed].map((part) => {
    if (typeof part !== 'string' || part.length > 65536 || !/^[A-Za-z0-9+/]*={0,2}$/.test(part))
      throw new Error('Invalid event bytes');
    return Buffer.from(part, 'base64');
  });
  const data = events[log.Name].decode(Buffer.concat(chunks));
  if (typeof data.amount === 'number' && !Number.isSafeInteger(data.amount)) throw new Error('Unsafe amount');
  const amount = data.amount.toString();
  if (!data.symbol || BigInt(amount) <= 0n) throw new Error('Invalid amount or symbol');
  const asset = { symbol: data.symbol, amount };
  return log.Name === 'Transferred'
    ? { ...asset, from: address(data.from), to: address(data.to), memo: data.memo }
    : { ...asset, payer: data.chargingAddress ? address(data.chargingAddress) : null };
}

export function formatAmount({ amount, symbol }, network) {
  const decimals = tokens[network]?.decimals[symbol];
  if (!Number.isInteger(decimals)) return amount + ' ' + symbol + ' (raw units)';
  if (!decimals) return amount + ' ' + symbol;
  const raw = amount.padStart(decimals + 1, '0');
  const tail = raw.slice(-decimals).replace(/0+$/, '');
  return raw.slice(0, -decimals) + (tail ? '.' + tail : '') + ' ' + symbol;
}

function requestedTransfer(call, contract) {
  if (call?.To !== contract || !['Transfer', 'TransferFrom'].includes(call.MethodName)) return null;
  const input = typeof call.Params === 'string' ? JSON.parse(call.Params) : call.Params;
  if (
    !input?.to ||
    !input.symbol ||
    !/^\d+$/.test(input.amount) ||
    (typeof input.amount !== 'string' && !Number.isSafeInteger(input.amount))
  )
    return null;
  return {
    from: call.MethodName === 'Transfer' ? call.From : input.from,
    to: input.to,
    symbol: input.symbol,
    amount: String(input.amount),
    memo: input.memo,
  };
}

export function summarize(tx, network) {
  const contract = tokens[network]?.contract;
  if (!contract) throw new Error('Unsupported network');
  const transfers = [],
    fees = new Map(),
    warnings = [];
  const logs = Array.isArray(tx.Logs) ? tx.Logs : [];
  for (const [index, log] of logs.entries()) {
    if (log?.Address !== contract) continue;
    try {
      if (log.Name === 'Transferred' && tx.Status === 'MINED') transfers.push(decode(log));
      if (log.Name === 'TransactionFeeCharged' && ['MINED', 'FAILED'].includes(tx.Status)) {
        const fee = decode(log);
        const key = JSON.stringify([fee.symbol, fee.payer]);
        const total = BigInt(fees.get(key)?.amount ?? 0) + BigInt(fee.amount);
        fees.set(key, { ...fee, amount: String(total) });
      }
    } catch {
      warnings.push('Could not decode ' + log.Name + ' at log ' + (index + 1) + '. Totals may be incomplete.');
    }
  }
  let requested = null;
  if (!transfers.length) {
    try {
      requested = requestedTransfer(tx.Transaction, contract);
    } catch {
      warnings.push('Could not read transfer parameters. See raw data below.');
    }
  }
  return { transfers, fees: [...fees.values()], warnings, requested };
}
