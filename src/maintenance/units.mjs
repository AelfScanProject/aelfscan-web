import Long from 'long';
import protobuf from 'protobufjs/minimal.js';
import events from './events.cjs';

// Keep int64 values exact in browser bundles, including under a strict CSP.
protobuf.util.Long = Long;
protobuf.configure();
export { events };

export function displayUnits(amount, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error('Cannot verify token precision.');
  if (!decimals) return amount;
  const raw = amount.padStart(decimals + 1, '0');
  const tail = raw.slice(-decimals).replace(/0+$/, '');
  return raw.slice(0, -decimals) + (tail ? '.' + tail : '');
}
