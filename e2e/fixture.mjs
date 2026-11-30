// Test-only, in-memory HTTP fixture. Never calls a real Firefly installation.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const sample = JSON.parse(readFileSync(new URL('../mocks/fixtures.json', import.meta.url), 'utf8'));
const dated = JSON.parse(readFileSync(new URL('../mocks/account-history.json', import.meta.url), 'utf8'));
const token = 'ledgerly-e2e-fictional-token';
const row = (type, id, attributes) => ({ type, id: String(id), attributes });
const currency = (id, code, name, symbol, primary, enabled = true) => row('currencies', id, { code, name, symbol, primary, enabled, decimal_places: 2 });
const today = () => new Date().toISOString().slice(0, 10);
function initial(phpDisabled = false) {
  const data = structuredClone(sample);
  const checking = data.accounts[0];
  if (!phpDisabled) data.accounts.push(row('accounts', '90', { ...checking.attributes, name: 'Peso wallet', currency_code: 'PHP', currency_symbol: '₱', current_balance: '12345.67' }));
  data.currencies = [currency(1, 'USD', 'US Dollar', '$', true), currency(2, 'PHP', 'Philippine Peso', '₱', false, !phpDisabled)];
  data.categories = [row('categories', 1, { name: 'Groceries' })];
  data.tags = [];
  data.transactions = [];
  data.bills = data.bills.map(b => ({ ...b, attributes: { ...b.attributes, currency_symbol: '$', currency_decimal_places: 2 } }));
  data.conversion = false;
  data.fail = null;
  data.writes = [];
  // Record attempts, not just successful mutations. No credentials or request bodies.
  data.requests = [];
  data.next = 1000;
  return data;
}
function paged(rows, url) {
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.max(1, Number(url.searchParams.get('limit') || 50));
  const data = rows.slice((page - 1) * limit, page * limit);
  return { data, meta: { pagination: { total: rows.length, count: data.length, per_page: limit, current_page: page, total_pages: Math.max(1, Math.ceil(rows.length / limit)) } } };
}
async function body(req) {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 128000) throw Error('Fixture payload too large'); }
  return text ? JSON.parse(text) : {};
}
export async function startFixture(restart = async () => { throw Error('No app to restart'); }) {
  let state = initial();
  const control = randomBytes(24).toString('hex');
  const server = createServer(async (req, res) => {
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    const done = () => { res.writeHead(204); res.end(); };
    const missing = () => json(404, { message: 'Unsupported fixture route' });
    const url = new URL(req.url, 'http://127.0.0.1');
    const method = req.method;
    try {
      if (url.pathname.startsWith('/__test/')) {
        if (req.headers['x-fixture-control'] !== control) return json(403, {});
        if (method === 'GET' && url.pathname === '/__test/state') return json(200, state);
        if (method !== 'POST') return missing();
        if (url.pathname === '/__test/reset') { state = initial((await body(req)).phpDisabled === true); return done(); }
        if (url.pathname === '/__test/conversion') { state.conversion = true; return done(); }
        if (url.pathname === '/__test/fail') { const b = await body(req); state.fail = { method: b.method, path: b.path }; return done(); }
        if (url.pathname === '/__test/restart') { await restart(); return done(); }
        return missing();
      }
      state.requests.push({ method, path: url.pathname });
      if (req.headers.authorization !== `Bearer ${token}`) return json(401, { message: 'Fixture token rejected' });
      if (!url.pathname.startsWith('/api/v1/')) return missing();
      const path = url.pathname.slice(8);
      const [resource, id, action, subId] = path.split('/');
      if (state.fail?.method === method && state.fail.path === path) { state.fail = null; return json(422, { message: 'PRIVATE_FIXTURE_ERROR', errors: { 'transactions.0.amount': ['PRIVATE_FIXTURE_ERROR'] } }); }
      if (method === 'GET') {
        if (path === 'about') return json(200, { data: { version: '6.7.8' } });
        if (path === 'about/user') return json(200, { data: { id: '1' } });
        if (path === 'preferences/convert_to_primary') return json(200, { data: row('preferences', 1, { name: 'convert_to_primary', data: state.conversion }) });
        if (path === 'summary/basic') return json(200, Object.fromEntries([['USD', '$', '11415.28'], ['PHP', '₱', '12345.67']].flatMap(([code, symbol, worth]) => ['net-worth', 'earned', 'spent', 'balance'].map(metric => [`${metric}-in-${code}`, { currency_code: code, currency_symbol: symbol, currency_decimal_places: 2, monetary_value: metric === 'net-worth' ? worth : '0.00' }]))));
        if (resource === 'insight' || resource === 'autocomplete') return json(200, []);
        if (path === 'search/accounts') {
          const term=(url.searchParams.get('query')||'').toLowerCase();
          return json(200,paged(state.accounts.filter(a=>a.attributes.name.toLowerCase().includes(term)),url));
        }
        if (path === 'search/transactions') {
          const query = url.searchParams.get('query') || '';
          const term = query.match(/description_contains:("(?:[^"\\]|\\.)*"|[^\s]+)/)?.[1];
          const search = term?.startsWith('"') ? JSON.parse(term) : term;
          return json(200, paged(state.transactions.filter(t => !search || t.attributes.transactions.some(s => s.description.toLowerCase().includes(search.toLowerCase()))), url));
        }
        if (resource === 'accounts' && !id) return json(200, paged(state.accounts.filter(a => !url.searchParams.has('active') || String(a.attributes.active) === url.searchParams.get('active')).map(a => ({ ...a, attributes: { ...a.attributes, current_balance_date: url.searchParams.get('date') || today() } })), url));
        if (resource === 'budgets' && action === 'limits') {
          const rows = state.limits[id] || [];
          if (!subId) return json(200, paged(rows, url));
          const item = rows.find(r => r.id === subId);
          return item ? json(200, { data: item }) : missing();
        }
        if (resource === 'accounts' && action === 'transactions' && url.searchParams.get('start') && url.searchParams.get('end') && url.searchParams.get('start') >= url.searchParams.get('end')) return json(422, {message:'The end date must be after the start date.'});
        if (['accounts', 'bills'].includes(resource) && action === 'transactions') return json(200, paged(state.transactions.filter(t => t.attributes.transactions.some(s => { const day=s.date.slice(0,10);const start=url.searchParams.get('start'),end=url.searchParams.get('end');return (resource === 'bills' ? s.bill_id === id : s.source_id === id || s.destination_id === id)&&(!start||day>=start)&&(!end||day<=end); })), url));
        if (Array.isArray(state[resource]) && !action) {
          const rows = state[resource];
          if (!id) return json(200, paged(rows, url));
          const item = rows.find(r => r.id === id || r.attributes.code === id);
          if (item && resource === 'accounts' && url.searchParams.has('date')) {
            const date = url.searchParams.get('date');
            return json(200, { data: { ...item, attributes: { ...item.attributes, current_balance: dated[date]?.[item.id] ?? null, current_balance_date: date } } });
          }
          return item ? json(200, { data: item }) : missing();
        }
        return missing();
      }
      const b = await body(req);
      if (resource === 'currencies') {
        const found = state.currencies.find(c => c.attributes.code === id);
        if (method === 'POST' && !id) { const item = row('currencies', state.next++, { ...b, enabled: true, primary: false }); state.currencies.push(item); return json(200, { data: item }); }
        if (!found) return missing();
        if (method === 'POST' && action === 'enable') { found.attributes.enabled = true; return done(); }
        if (method === 'POST' && action === 'disable') { if (found.attributes.primary || ['USD', 'PHP'].includes(id)) return json(409, {}); found.attributes.enabled = false; return done(); }
        if (method === 'POST' && action === 'primary') { if (!found.attributes.enabled) return json(422, {}); state.currencies.forEach(c => { c.attributes.primary = c === found; }); return done(); }
        if (method === 'PUT' && !action) { Object.assign(found.attributes, b); return json(200, { data: found }); }
        if (method === 'DELETE' && !action && !found.attributes.enabled && !found.attributes.primary) { state.currencies = state.currencies.filter(c => c !== found); return done(); }
      }
      if (resource === 'transactions' && !action) {
        const old = state.transactions.find(t => t.id === id);
        if (method === 'DELETE' && old) { state.transactions = state.transactions.filter(t => t !== old); state.writes.push({ method, path, body: b }); return done(); }
        if ((method === 'POST' && !id) || (method === 'PUT' && old)) {
          if (!Array.isArray(b.transactions) || !b.transactions.length) return json(422, {});
          const txId = old?.id || String(state.next++);
          const splits = b.transactions.map((s, index) => {
            const prev = old?.attributes.transactions.find(t => t.transaction_journal_id === String(s.transaction_journal_id)) || old?.attributes.transactions[index] || {};
            const split = { ...prev, ...s, transaction_journal_id: prev.transaction_journal_id || String(state.next++), reconciled: false };
            for (const side of ['source', 'destination']) {
              const account = state.accounts.find(a => a.id === String(split[`${side}_id`]) || a.attributes.name === split[`${side}_name`]);
              if (account) { split[`${side}_id`] = account.id; split[`${side}_name`] = account.attributes.name; }
            }
            for (const prefix of ['', 'foreign_']) {
              const c = state.currencies.find(c => c.attributes.code === split[`${prefix}currency_code`]);
              if (c) { split[`${prefix}currency_symbol`] = c.attributes.symbol; split[`${prefix}currency_decimal_places`] = c.attributes.decimal_places; }
            }
            split.bill_name = state.bills.find(x => x.id === split.bill_id)?.attributes.name ?? null;
            split.tags ??= [];
            return split;
          });
          const item = row('transactions', txId, { group_title: b.group_title ?? old?.attributes.group_title ?? null, transactions: splits });
          state.transactions = [item, ...state.transactions.filter(t => t.id !== txId)]; state.writes.push({ method, path, body: b }); return json(200, { data: item });
        }
      }
      if (resource === 'budgets' && action === 'limits') {
        if (!state.budgets.some(r => r.id === id)) return missing();
        const rows = state.limits[id] ??= [];
        const old = rows.find(r => r.id === subId);
        if (method === 'POST' && !subId) { const item = row('budget_limits', state.next++, { ...b, budget_id: id, spent: [], currency_symbol: '$', currency_decimal_places: 2 }); rows.push(item); return json(200, { data: item }); }
        if (method === 'PUT' && old) { Object.assign(old.attributes, b); return json(200, { data: old }); }
        if (method === 'DELETE' && old) { state.limits[id] = rows.filter(r => r !== old); return done(); }
      }
      if (resource === 'bills' && !action) {
        const old = state.bills.find(r => r.id === id);
        if (method === 'POST' && !id) { const item = row('bills', state.next++, { ...b, currency_symbol: '$', currency_decimal_places: 2 }); state.bills.push(item); return json(200, { data: item }); }
        if (method === 'PUT' && old) { Object.assign(old.attributes, b); return json(200, { data: old }); }
        if (method === 'DELETE' && old) { state.bills = state.bills.filter(r => r !== old); return done(); }
      }
      if (resource === 'budgets' && !action) {
        const old = state.budgets.find(t => t.id === id);
        if (method === 'POST' && !id) { const item = row('budgets', state.next++, { auto_budget_type: 'none', ...b }); state.budgets.push(item); return json(200, { data: item }); }
        if (method === 'PUT' && old) { Object.assign(old.attributes, b); return json(200, { data: old }); }
        if (method === 'DELETE' && old) { state.budgets = state.budgets.filter(t => t !== old); delete state.limits[id]; return done(); }
      }
      return missing();
    } catch { return json(500, { message: 'Fixture handler failed' }); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, token, control, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}
