const isHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
const isHeight = (value) => Number.isSafeInteger(value) && value > 0;
const mismatch = () => new Error('The node response does not match this chain or query. Please retry.');
const missing = () => new Error('Not found on this chain. Check the network and try again later.');

export function parseQuery(raw, kind = 'auto') {
  const input = raw.trim();
  if (kind === 'auto' || kind === 'address') {
    const address = input.match(/^(?:ELF_([1-9A-HJ-NP-Za-km-z]{36,50})_(AELF|tDVV)|([1-9A-HJ-NP-Za-km-z]{36,50}))$/);
    if (address)
      return { kind: 'address', value: address[1] || address[3], ...(address[2] ? { chain: address[2] } : {}) };
    if (kind === 'address') throw new Error('Enter a valid address.');
  }
  const value = input.toLowerCase().replace(/^0x/, '');
  if (isHash(value)) return { kind, value };
  if (kind !== 'tx' && /^[1-9]\d*$/.test(input) && isHeight(Number(input))) return { kind: 'block', value: input };
  throw new Error('Enter an address, a positive block height or a 64-character hexadecimal hash.');
}

async function request(url, fetcher, signal, rawTransaction) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 8500);
  try {
    const response = await fetcher(url, {
      ...(rawTransaction
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rawTransaction }) }
        : {}),
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (response.status === 429) throw new Error('The node is busy. Try again in a moment.');
    if (rawTransaction) {
      if (response.status !== 200) throw new Error('Balance query unavailable. Please retry.');
      return (await response.text()).trim();
    }
    if (!response.ok && ![400, 403, 404].includes(response.status)) throw new Error('Node unavailable. Please retry.');
    const data = await response.json();
    if (String(data?.Error?.Code) === '20001') throw missing();
    if (!response.ok || !data) throw new Error('Node unavailable. Please retry.');
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The node timed out. Please retry.');
    if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('Node unavailable. Please retry.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export function createNode(chain, origin, fetcher = fetch) {
  const get = (path, signal) => request(origin + '/api/blockChain/' + path, fetcher, signal);

  async function status(signal) {
    const state = await get('chainStatus', signal);
    if (
      state.ChainId !== chain ||
      !isHeight(state.BestChainHeight) ||
      !isHeight(state.LastIrreversibleBlockHeight) ||
      state.LastIrreversibleBlockHeight > state.BestChainHeight
    )
      throw mismatch();
    return state;
  }

  async function getBlock(value, signal) {
    const byHash = isHash(value);
    if (!byHash && !isHeight(Number(value))) throw mismatch();
    const path = byHash ? 'block?blockHash=' : 'blockByHeight?blockHeight=';
    const block = await get(path + value + '&includeTransactions=true', signal);
    const { Header: header, Body: body, BlockHash: hash } = block;
    if (
      header?.ChainId !== chain ||
      !isHeight(header.Height) ||
      !isHash(hash) ||
      !Number.isFinite(Date.parse(header.Time)) ||
      (byHash ? hash !== value : header.Height !== Number(value)) ||
      !Array.isArray(body?.Transactions) ||
      body.Transactions.length !== body.TransactionsCount ||
      !body.Transactions.every(isHash)
    )
      throw mismatch();
    return block;
  }

  async function lookup({ kind, value }, state, signal) {
    if (state.ChainId !== chain) throw mismatch();
    let receipt;
    let block;
    if (kind !== 'block') {
      if (!isHash(value)) throw mismatch();
      const tx = await get('transactionResult?transactionId=' + value, signal);
      if (tx.TransactionId !== value || typeof tx.Status !== 'string') throw mismatch();
      if (tx.Status === 'NOTEXISTED') {
        if (kind === 'tx') throw missing();
      } else {
        if (['PENDING', 'PENDING_VALIDATION'].includes(tx.Status)) return { receipt: tx, finality: 'Pending' };
        if (['NODEVALIDATIONFAILED', 'CONFLICT', 'EXPIRED', 'CANCELED'].includes(tx.Status))
          return { receipt: tx, finality: 'Not confirmed' };
        if (!['MINED', 'FAILED'].includes(tx.Status) || !isHeight(tx.BlockNumber) || !isHash(tx.BlockHash))
          throw mismatch();
        try {
          block = await getBlock(tx.BlockNumber, signal);
        } catch (error) {
          throw new Error('Receipt received. Cannot verify its block yet. Please retry.', { cause: error });
        }
        if (tx.BlockHash !== block.BlockHash || !block.Body.Transactions.includes(value)) throw mismatch();
        receipt = tx;
      }
    }
    if (!block) {
      block = await getBlock(value, signal);
      if (isHash(value)) {
        const canonical = await getBlock(block.Header.Height, signal);
        if (canonical.BlockHash !== block.BlockHash) throw mismatch();
      }
    }
    if (
      block.Header.Height === state.LastIrreversibleBlockHeight &&
      block.BlockHash !== state.LastIrreversibleBlockHash
    )
      throw mismatch();
    const finality = block.Header.Height <= state.LastIrreversibleBlockHeight ? 'Irreversible' : 'Awaiting finality';
    return { block, receipt, finality };
  }
  async function balance(account, symbol = 'ELF', signal) {
    const { readBalance } = await import('./balance.mjs');
    return readBalance(chain, account, symbol, (raw) =>
      request(origin + '/api/blockChain/executeTransaction', fetcher, signal, raw),
    );
  }
  return { status, lookup, balance };
}
