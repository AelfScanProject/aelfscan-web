import { createNode, parseQuery } from './node.mjs';

const $ = (selector) => document.querySelector(selector);
const result = $('#result'),
  input = $('input'),
  feedback = $('#feedback');
const network = location.pathname.split('/')[1] || (location.hostname === 'tdvv-explorer.aelf.io' ? 'tDVV' : 'AELF');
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
function showReceipt(tx, block) {
  const dl = element('dl');
  const status = element(
    'span',
    tx.Status,
    tx.Status === 'MINED' ? 'success' : tx.Status === 'FAILED' ? 'failure' : '',
  );
  dl.append(...row('Transaction ID', tx.TransactionId), ...row('Execution status', status));
  if (block)
    dl.append(
      ...row('Block', link('block', block.Header.Height)),
      ...row('Block hash', block.BlockHash),
      ...row('Time (UTC)', new Date(block.Header.Time).toISOString().replace('T', ' ').replace('Z', '')),
    );
  if (tx.Transaction)
    dl.append(
      ...row('From', tx.Transaction.From),
      ...row('To', tx.Transaction.To),
      ...row('Method', tx.Transaction.MethodName),
    );
  result.replaceChildren(element('h2', 'Transaction details'), dl);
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
async function run(query, push = false) {
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  feedback.hidden = true;
  $('#refresh').disabled = true;
  stat('#latest');
  stat('#lib');
  result.textContent = 'Loading ' + network + ' data...';
  try {
    const state = await node.status(signal);
    if (signal.aborted) return;
    stat('#latest', state.BestChainHeight);
    stat('#lib', state.LastIrreversibleBlockHeight);
    const { block, receipt, finality } = await node.lookup(
      query || parseQuery(String(state.LastIrreversibleBlockHeight)),
      state,
      signal,
    );
    if (signal.aborted) return;
    if (receipt) showReceipt(receipt, block);
    else showBlock(block, !query);
    if (query) {
      const dl = $('dl');
      dl.append(...row('Finality', element('span', finality, finality === 'Irreversible' ? 'success' : '')));
      const url = path(receipt ? 'tx' : 'block', query.value);
      if (push && location.pathname !== url) history.pushState(null, '', url);
    }
    document.title = result.querySelector('h2').textContent + ' | ' + network + ' | aelfscan';
  } catch (error) {
    if (signal.aborted) return;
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
    console.warn('[node-lookup]', network, error.message);
  } finally {
    if (!signal.aborted) $('#refresh').disabled = false;
  }
}
$('form').onsubmit = (event) => {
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
