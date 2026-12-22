import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { sha256 } from '@noble/hashes/sha256';
import elliptic from 'elliptic';
import { events, displayUnits } from './units.mjs';
import { tokens } from './tokens.mjs';

const digest = (bytes) => sha256(sha256(bytes));
const invalid = () => new Error('Invalid node response. Please retry.');

export function checkedAddress(input) {
  const raw =
    typeof input === 'string' && /^[1-9A-HJ-NP-Za-km-z]{36,50}$/.test(input) ? bs58.decodeUnsafe(input) : null;
  const value = raw?.subarray(0, 32);
  if (raw?.length !== 36 || !Buffer.from(raw.subarray(32)).equals(Buffer.from(digest(value).subarray(0, 4))))
    throw new Error('Invalid address. Check the address and its checksum.');
  return { value };
}

// View calls use an ephemeral caller, never the account whose balance is being read.
function reader(contract, execute) {
  const ec = new elliptic.ec('secp256k1');
  const key = ec.genKeyPair({ entropy: globalThis.crypto.getRandomValues(new Uint8Array(32)) });
  const from = { value: digest(Uint8Array.from(key.getPublic().encode())) };
  const to = checkedAddress(contract);
  return async (methodName, input, output) => {
    const tx = { from, to, methodName, params: events[methodName + 'Input'].encode(input).finish() };
    const encode = () => events.ViewTransaction.encode(tx).finish();
    const sig = key.sign(sha256(encode()), { canonical: true });
    tx.signature = Uint8Array.from([...sig.r.toArray('be', 32), ...sig.s.toArray('be', 32), sig.recoveryParam]);
    const hex = await execute(Buffer.from(encode()).toString('hex'));
    if (hex === '' && methodName === 'GetTokenInfo') throw new Error('Token not found on this network.');
    if (!/^(?:[a-f0-9]{2})+$/i.test(hex)) throw invalid();
    try {
      return output.decode(Buffer.from(hex, 'hex'));
    } catch {
      throw invalid();
    }
  };
}

export async function readBalance(network, account, token, execute) {
  const owner = checkedAddress(account);
  const symbol = token.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,30}(-[0-9]{1,19})?$/.test(symbol)) throw new Error('Enter a valid token symbol.');
  const read = reader(tokens[network].contract, execute);
  const info = await read('GetTokenInfo', { symbol }, events.TokenInfo);
  if (info.symbol !== symbol) throw new Error('Token information does not match the requested symbol.');
  const { decimals } = info;
  // Proto3 omits zero-valued fields. Fail closed if a known asset's precision changes.
  const expected = tokens[network].decimals[symbol];
  if (decimals < 0 || decimals > 18 || (expected !== undefined && expected !== decimals))
    throw new Error('Cannot verify token precision.');
  const result = await read('GetBalance', { symbol, owner }, events.GetBalanceOutput);
  if (result.symbol !== symbol || !result.owner || !Buffer.from(owner.value).equals(Buffer.from(result.owner.value)))
    throw new Error('Balance does not match the requested address or token.');
  const amount = result.balance.toString();
  if (!/^\d+$/.test(amount) || (typeof result.balance === 'number' && !Number.isSafeInteger(result.balance)))
    throw invalid();
  return { amount, symbol, decimals, display: displayUnits(amount, decimals) + ' ' + symbol };
}
