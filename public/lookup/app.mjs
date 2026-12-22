import { createNode, parseQuery } from './node.mjs';

const $ = (selector) => document.querySelector(selector);
const result = $('#result'),
  input = $('input[type="search"]'),
  feedback = $('#feedback');
const routeChain = location.pathname.split('/')[1];
const network =
  routeChain === 'multiChain'
    ? route().chain
    : routeChain || (location.hostname === 'tdvv-explorer.aelf.io' ? 'tDVV' : 'AELF');
const networks = Array.from(document.querySelectorAll('nav a[data-node]'), (a) => [a, a.pathname]);
const tab = document.querySelector('nav a[href="/' + network + '"]');
tab.setAttribute('aria-current', 'page');
const node = createNode(network, tab.dataset.node);
$('#source').textContent = new URL(tab.dataset.node).hostname;

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function path(type, value) {
  return '/' + network + '/' + type + '/' + value;
}
function link(type, value) {
  const a = element('a', value);
  a.href = path(type, value);
  return a;
}
function addressLink(value) {
  return typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{36,50}$/.test(value) ? link('address', value) : value;
}
function row(label, value) {
  const dd = element('dd');
  dd.append(value ?? 'Unavailable');
  return [element('dt', label), dd];
}
function showBlock(block, home) {
  const { Header: header, Body: body, BlockHash: hash } = block;
  const title = element('h2', home ? 'Latest irreversible block' : 'Block details');
  const dl = element('dl');
  dl.append(
    ...row('Height', link('block', header.Height)),
    ...row('Block hash', hash),
    ...row('Time (UTC)', new Date(header.Time).toISOString().replace('T', ' ').replace('Z', '')),
  );
  result.replaceChildren(title, dl);
  const list = element('ol');
  result.append(element('h3', 'Transactions (' + body.TransactionsCount + ')'), list);
  let index = 0;
  const more = element('button', 'Show more');
  function page() {
    for (const id of body.Transactions.slice(index, index + 25)) {
      const item = element('li');
      item.append(link('tx', id));
      list.append(item);
      index++;
    }
    if (index < body.TransactionsCount) result.append(more);
    else more.remove();
  }
  more.onclick = page;
  page();
}
function rawData(label, data) {
  const section = element('details');
  const body = element('pre');
  section.append(element('summary', label), body);
  section.ontoggle = () => {
    if (section.open && !body.textContent)
      body.textContent = typeof data === 'string' ? data : JSON.stringify(data ?? null, null, 2);
  };
  return section;
}

function showTransfer(info, formatAmount, requested = false) {
  const list = element('dl', null, 'transfer');
  list.append(
    ...row(requested ? 'Requested amount' : 'Amount', element('strong', formatAmount(info, network))),
    ...row('Sender', addressLink(info.from)),
    ...row('Recipient', addressLink(info.to)),
  );
  if (info.memo) list.append(...row('Memo', element('bdi', info.memo)));
  return list;
}

async function showFunds(tx, section) {
  try {
    const { summarize, formatAmount } = await import('./receipt.mjs');
    const { transfers, fees, requested, warnings } = summarize(tx, network);
    section.replaceChildren();
    if (transfers.length) {
      section.append(element('h3', 'Token transfers (' + transfers.length + ')'));
      for (const entry of transfers) section.append(showTransfer(entry, formatAmount));
    } else if (requested) {
      section.append(
        element('h3', 'Transfer request'),
        element('p', 'No completed transfer was verified from the receipt.'),
        showTransfer(requested, formatAmount, true),
      );
    }
    for (const message of warnings) section.append(element('p', message, 'failure'));
    const costs = element('dl');
    if (!fees.length) costs.append(...row('Transaction fee', 'No verified fee event in this receipt'));
    for (const fee of fees)
      costs.append(
        ...row('Transaction fee', formatAmount(fee, network)),
        ...row('Fee payer', addressLink(fee.payer) ?? 'Unknown'),
      );
    section.append(costs);
  } catch (error) {
    console.warn('[receipt]', network, error.name);
    section.textContent = 'Unable to decode transfers and fees. Raw data is available below.';
  }
}
function showReceipt(tx, block, finality) {
  const dl = element('dl');
  const status = element(
    'span',
    tx.Status,
    tx.Status === 'MINED' ? 'success' : tx.Status === 'FAILED' ? 'failure' : '',
  );
  const execution = element('dl');
  execution.append(
    ...row('Execution status', status),
    ...row('Finality', element('span', finality, finality === 'Irreversible' ? 'success' : '')),
  );
  dl.append(...row('Transaction ID', tx.TransactionId));
  if (block)
    dl.append(
      ...row('Block', link('block', block.Header.Height)),
      ...row('Block hash', block.BlockHash),
      ...row('Time (UTC)', new Date(block.Header.Time).toISOString().replace('T', ' ').replace('Z', '')),
    );
  if (tx.Transaction)
    dl.append(
      ...row('Caller', addressLink(tx.Transaction.From)),
      ...row('Contract address', addressLink(tx.Transaction.To)),
      ...row('Method', tx.Transaction.MethodName),
    );
  const funds = element('section', 'Reading receipt...');
  result.replaceChildren(
    element('h2', 'Transaction details'),
    execution,
    funds,
    element('h3', 'Transaction overview'),
    dl,
    rawData('Parameters', tx.Transaction?.Params),
    rawData('Logs (' + (tx.Logs?.length ?? 0) + ')', tx.Logs),
  );
  void showFunds(tx, funds);
}
function stat(selector, height) {
  const a = $(selector);
  a.textContent = height ? height.toLocaleString('en-US') : '...';
  if (height) a.href = path('block', height);
  else a.removeAttribute('href');
}
function route() {
  const [, , kind, value] = location.pathname.split('/');
  input.value = value || '';
  return value ? parseQuery(value, kind) : null;
}

let current;
let retryQuery;
function addressView(query) {
  if ($('#account')?.textContent !== query.value) {
    result.replaceChildren($('#address-view').content.cloneNode(true));
    $('#account').textContent = query.value;
    $('#chain').textContent = network;
    $('#token-form').onsubmit = (event) => {
      event.preventDefault();
      retryQuery = { ...query, symbol: $('#token').value.trim().toUpperCase() };
      run(retryQuery);
    };
  }
  $('#token').value = query.symbol ?? 'ELF';
  const amount = $('#amount');
  amount.textContent = 'Checking balance...';
  document.title = 'Address balance | ' + network + ' | aelfscan';
  return amount;
}

async function run(query, push = false) {
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  feedback.hidden = true;
  $('#refresh').disabled = true;
  stat('#latest');
  stat('#lib');
  const address = query?.kind === 'address';
  for (const [a, base] of networks) a.href = base;
  let amount;
  if (!address || $('#account')?.textContent !== query.value) result.textContent = 'Loading ' + network + ' data...';
  try {
    if (address) {
      const { checkedAddress } = await import('./balance.mjs');
      if (signal.aborted) return;
      checkedAddress(query.value);
      if (query.chain && query.chain !== network) {
        location.assign('/' + query.chain + '/address/' + query.value);
        return;
      }
      const url = path('address', query.value);
      for (const [a, base] of networks) a.href = base + '/address/' + query.value;
      if (push && location.pathname !== url) history.pushState(null, '', url);
      input.value = query.value;
      amount = addressView(query);
    }
    const state = await node.status(signal);
    if (signal.aborted) return;
    stat('#latest', state.BestChainHeight);
    stat('#lib', state.LastIrreversibleBlockHeight);
    if (address) {
      const balance = await node.balance(query.value, query.symbol, signal);
      if (!signal.aborted)
        amount.replaceChildren(element('strong', balance.display), element('small', 'Decimals: ' + balance.decimals));
      return;
    }
    const { block, receipt, finality } = await node.lookup(
      query || parseQuery(String(state.LastIrreversibleBlockHeight)),
      state,
      signal,
    );
    if (signal.aborted) return;
    if (receipt) showReceipt(receipt, block, finality);
    else showBlock(block, !query);
    if (query) {
      if (!receipt)
        $('dl').append(...row('Finality', element('span', finality, finality === 'Irreversible' ? 'success' : '')));
      const url = path(receipt ? 'tx' : 'block', query.value);
      if (push && location.pathname !== url) history.pushState(null, '', url);
    }
    document.title = result.querySelector('h2').textContent + ' | ' + network + ' | aelfscan';
  } catch (error) {
    if (signal.aborted) return;
    console.warn('[node-lookup]', network, error.message);
    if (amount) {
      amount.replaceChildren(element('span', error.message, 'failure'));
      return;
    }
    const retry = element('button', 'Retry');
    if (push && location.pathname !== '/' + network) history.pushState(null, '', '/' + network);
    document.title = 'Query unavailable | ' + network + ' | aelfscan';
    retry.onclick = () => {
      input.value = query?.value || '';
      run(query, push);
    };
    result.replaceChildren(
      element('h2', 'Query unavailable'),
      element('p', network + ' ' + (query?.value || '')),
      element('p', error.message),
      retry,
    );
  } finally {
    if (!signal.aborted) $('#refresh').disabled = false;
  }
}
$('form[role="search"]').onsubmit = (event) => {
  event.preventDefault();
  try {
    retryQuery = parseQuery(input.value);
    run(retryQuery, true);
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
  }
};
function openPage() {
  retryQuery = route();
  run(retryQuery);
}
input.oninput = () => {
  feedback.hidden = true;
};
$('#submit').disabled = false;
$('#refresh').onclick = () => run(retryQuery, true);
window.addEventListener('popstate', openPage);
window.addEventListener('pagehide', () => current?.abort());
window.addEventListener('pageshow', (event) => {
  if (event.persisted) openPage();
});
openPage();
