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
  data['link-types'] = [row('link_types', 3, { name: 'Paid', inward: 'is (partially) paid for by', outward: '(partially) pays for', editable: false }),row('link_types', 1, { name: 'Related', inward: 'relates to', outward: 'relates to', editable: false })];
  data['transaction-links'] = [];
  data.goalEvents = [];
  data.bills = data.bills.map(b => ({ ...b, attributes: { ...b.attributes, currency_symbol: '$', currency_decimal_places: 2 } }));
  data.conversion = false;
  data.fail = null;
  data.writes = [];
  // Record attempts, not just successful mutations. No credentials or request bodies.
  data.requests = [];
  data.next = 1000;
  return data;
}
// Explicit synthetic statement scenarios; never infer accounting behavior from fixture balances.
function reconciliationScenario(state, scenario) {
  const cases = ['split', 'php', 'unsupported', 'pagination', 'empty', 'incomplete', 'failed', 'archived'];
  if (!cases.includes(scenario)) throw Error('Unknown statement fixture scenario');
  const id = scenario === 'php' ? '90' : '1';
  const currency = scenario === 'php' ? 'PHP' : 'USD';
  const symbol = currency === 'PHP' ? '₱' : '$';
  const account = state.accounts.find(a => a.id === id);
  const closing = scenario === 'php' ? '20.00' : scenario === 'pagination' ? '51.00' : scenario === 'empty' ? '0.00' : '100.00';
  Object.assign(account.attributes, { opening_balance: '0.00', opening_balance_date: '2025-06-01', current_balance: closing, current_balance_date: '2025-06-30', active: scenario !== 'archived' });
  const journal = (n, amount, description) => ({ type: 'deposit', date: '2025-06-15T12:00:00+08:00', amount, description,
    currency_code: currency, currency_symbol: symbol, currency_decimal_places: 2, source_id: '6', source_name: 'Employer', source_type: 'revenue',
    destination_id: id, destination_name: account.attributes.name, destination_type: 'asset', transaction_journal_id: String(n),
    reconciled: false, foreign_amount: null, foreign_currency_code: null, tags: [] });
  const group = (n, transactions) => row('transactions', n, { group_title: transactions.length > 1 ? 'Statement split' : null, transactions });
  state.transactions = scenario === 'empty' ? [] : scenario === 'pagination' ? Array.from({ length: 51 }, (_, i) => group(8000+i, [journal(8100+i, '1.00', `Statement item ${i+1}`)])) : scenario === 'php' ? [group(8000, [journal(8100, '20.00', 'Peso deposit')])] : [group(8000, [journal(8100, '60.00', 'Statement first journal'), journal(8101, '40.00', 'Statement second journal')])];
  if (scenario === 'unsupported') state.transactions[0].attributes.transactions[1].reconciled = true;
  state.statement = { scenario, id, closing, requests: [] };
}
function paged(rows, url) {
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.max(1, Number(url.searchParams.get('limit') || 50));
  const data = rows.slice((page - 1) * limit, page * limit);
  return { data, meta: { pagination: { total: rows.length, count: data.length, per_page: limit, current_page: page, total_pages: Math.max(1, Math.ceil(rows.length / limit)) } } };
}
function pagedTransactions(rows,url) {
  const page=Math.max(1,Number(url.searchParams.get('page')||1)),limit=Math.max(1,Number(url.searchParams.get('limit')||50));
  let total=0;const data=[];
  for(const item of rows){if(total>=(page-1)*limit&&total<page*limit)data.push(item);total+=item.attributes.transactions.length;}
  return {data,meta:{pagination:{total,count:data.length,per_page:limit,current_page:page,total_pages:Math.max(1,Math.ceil(total/limit))}}};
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
        if (url.pathname === '/__test/reconciliation') { reconciliationScenario(state, (await body(req)).scenario); return done(); }
        if (url.pathname === '/__test/transaction-status') {
          const b=await body(req);
          if(b.reconcileId){const g=state.transactions.find(x=>x.id===b.reconcileId);if(!g)return json(404,{});g.attributes.transactions[0].reconciled=true;return done();}
          const base={...sample.transactions[0].attributes.transactions[0],date:today()+'T12:00:00+00:00',reconciled:false,source_type:'asset',destination_type:'expense'};
          const make=(description,type,reconciled,id)=>({...base,description,type,reconciled,transaction_journal_id:String(id)});
          state.transactions=[row('transactions','9001',{group_title:'Mixed status',transactions:[make('Protected sibling','withdrawal',false,9011),make('Already reconciled','withdrawal',true,9012)]}),row('transactions','9002',{transactions:[make('Initial account entry','opening balance',false,9021)]}),row('transactions','9003',{transactions:[make('Correction entry','reconciliation',false,9031)]}),row('transactions','9004',{transactions:[make('Credit entry','liability credit',false,9041)]}),row('transactions','9005',{transactions:[make('Debit entry','liability debit',false,9051)]}),row('transactions','9006',{transactions:[make('Ordinary entry','withdrawal',false,9061)]})];
          return done();
        }
        if (url.pathname === '/__test/bill-note') { const b=await body(req); const bill=state.bills.find(x=>x.id===b.id); if(!bill||typeof b.notes!=='string')return json(400,{}); bill.attributes.notes=b.notes; return done(); }
        if (url.pathname === '/__test/conversion') { state.conversion = true; return done(); }
        if (url.pathname === '/__test/balance-unknown-scope') { state.accounts.push(row('accounts', '990001', { ...state.accounts[0].attributes, name:'Unrecognized account', type:'unrecognized', active:true })); return done(); }
        if (url.pathname === '/__test/fail') { const b = await body(req); state.fail = { method: b.method, path: b.path, field: b.field === "transactions.0.notes" ? b.field : "transactions.0.amount" }; return done(); }
        if (url.pathname === '/__test/restart') { await restart(); return done(); }
        return missing();
      }
      state.requests.push({ method, path: url.pathname });
      if (req.headers.authorization !== `Bearer ${token}`) return json(401, { message: 'Fixture token rejected' });
      if (!url.pathname.startsWith('/api/v1/')) return missing();
      const path = url.pathname.slice(8);
      const [resource, id, action, subId] = path.split('/');
      if (state.fail?.method === method && state.fail.path === path) { const field=state.fail.field; state.fail = null; return json(422, { message: 'PRIVATE_FIXTURE_ERROR', errors: { [field]: ['PRIVATE_FIXTURE_ERROR'] } }); }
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
          // The pinned backend can return only matching journals, rather than whole groups.
          // Deliberately leave advanced metadata filtering to the client in this fixture.
          const matches = state.transactions.map(t=>({...t,attributes:{...t.attributes,transactions:t.attributes.transactions.filter(s=>!search||s.description.toLowerCase().includes(search.toLowerCase()))}})).filter(t=>t.attributes.transactions.length);
          return json(200, paged(matches, url));
        }
        if (resource === 'accounts' && !id) return json(200, paged(state.accounts.filter(a => !url.searchParams.has('active') || String(a.attributes.active) === url.searchParams.get('active')).map(a => ({ ...a, attributes: { ...a.attributes, current_balance_date: url.searchParams.get('date') || today() } })), url));
        if (resource === 'budgets' && action === 'limits') {
          const rows = state.limits[id] || [];
          if (!subId) return json(200, paged(rows, url));
          const item = rows.find(r => r.id === subId);
          return item ? json(200, { data: item }) : missing();
        }
        if (resource === 'accounts' && action === 'transactions' && url.searchParams.get('start') && url.searchParams.get('end') && url.searchParams.get('start') >= url.searchParams.get('end')) return json(422, {message:'The end date must be after the start date.'});
        if (resource === 'accounts' && action === 'transactions' && state.statement?.id === id && url.searchParams.get('type') === 'all') {
          state.statement.requests.push(Object.fromEntries(url.searchParams));
          if (state.statement.scenario === 'failed') return json(503, { message: 'PRIVATE_STATEMENT_ERROR' });
          const groups = state.transactions.filter(t => t.attributes.transactions.some(s => {
            const day = s.date.slice(0, 10);
            return (s.source_id === id || s.destination_id === id) && day >= url.searchParams.get('start') && day <= url.searchParams.get('end');
          }));
          const result = pagedTransactions(groups, url);
          if (state.statement.scenario === 'incomplete') result.meta.pagination.total += 1;
          return json(200, result);
        }
        if (['accounts', 'bills'].includes(resource) && action === 'transactions') return json(200, paged(state.transactions.filter(t => t.attributes.transactions.some(s => { const day=s.date.slice(0,10);const start=url.searchParams.get('start'),end=url.searchParams.get('end');return (resource === 'bills' ? s.bill_id === id : s.source_id === id || s.destination_id === id)&&(!start||day>=start)&&(!end||day<=end); })), url));
        if(resource==='transaction-journals'&&action==='links') {
          if(!state.transactions.some(t=>t.attributes.transactions.some(s=>s.transaction_journal_id===id)))return missing();
          return json(200,paged(state['transaction-links'].filter(l=>l.attributes.inward_id===id||l.attributes.outward_id===id),url));
        }
        if (resource === 'transactions' && action === 'piggy-bank-events') {
          if(!state.transactions.some(t=>t.id===id))return missing();
          return json(200,paged(state.goalEvents.filter(e=>e.attributes.transaction_group_id===id),url));
        }
        if (resource === 'piggy-banks' && action === 'events') {
          if(!state['piggy-banks'].some(g=>g.id===id))return missing();
          return json(200,paged(state.goalEvents.filter(e=>e.attributes.piggy_bank_id===id),url));
        }
        if (Array.isArray(state[resource]) && !action) {
          const rows = state[resource];
          if (!id) return json(200, resource==='transactions'?pagedTransactions(rows,url):paged(rows, url));
          const item = rows.find(r => r.id === id || r.attributes.code === id);
          if (item && resource === 'accounts' && url.searchParams.has('date')) {
            const date = url.searchParams.get('date');
            const explicit = state.statement?.id === item.id ? (date === '2025-05-31' ? '0.00' : date === '2025-06-30' ? state.statement.closing : undefined) : undefined;
            return json(200, { data: { ...item, attributes: { ...item.attributes, current_balance: explicit ?? dated[date]?.[item.id] ?? null, current_balance_date: date } } });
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
      if(resource==='transaction-links'&&!action){
        if(method==='POST'&&!id){
          const journals=state.transactions.flatMap(t=>t.attributes.transactions.map(s=>s.transaction_journal_id));
          if(!state['link-types'].some(t=>t.id===b.link_type_id)||b.inward_id===b.outward_id||!journals.includes(b.inward_id)||!journals.includes(b.outward_id))return json(422,{});
          if(state['transaction-links'].some(l=>[l.attributes.inward_id,l.attributes.outward_id].includes(b.inward_id)&&[l.attributes.inward_id,l.attributes.outward_id].includes(b.outward_id)))return json(422,{});
          const item=row('transactionLinks',state.next++,{...b,notes:b.notes??null});state['transaction-links'].push(item);state.writes.push({method,path,body:b});return json(200,{data:item});
        }
        if(method==='DELETE'&&state['transaction-links'].some(l=>l.id===id)){state['transaction-links']=state['transaction-links'].filter(l=>l.id!==id);state.writes.push({method,path,body:b});return done();}
        return missing();
      }
      if (resource === 'transactions' && !action) {
        const old = state.transactions.find(t => t.id === id);
        if (method === 'DELETE' && old) { state.transactions = state.transactions.filter(t => t !== old); state.writes.push({ method, path, body: b }); return done(); }
        if ((method === 'POST' && !id) || (method === 'PUT' && old)) {
          if (!Array.isArray(b.transactions) || !b.transactions.length) return json(422, {});
          const linked = b.transactions.filter(s=>s.piggy_bank_id!==undefined);
          let goal, allocation;
          if(linked.length){
            const s=linked[0];goal=state['piggy-banks'].find(g=>g.id===String(s.piggy_bank_id));
            if(old||b.transactions.length!==1||s.type!=='transfer'||!goal||goal.attributes.accounts?.length!==1||goal.attributes.accounts[0].account_id!==s.destination_id||goal.attributes.currency_code!==s.currency_code||s.foreign_amount||!/^\d+(?:\.\d{1,2})?$/.test(s.amount))return json(422,{});
            const cents=x=>{const [whole,frac='']=x.split('.');return BigInt(whole)*100n+BigInt(frac.padEnd(2,'0'));};
            const total=cents(goal.attributes.current_amount)+cents(s.amount);
            if(total>cents(goal.attributes.target_amount))return json(422,{});
            allocation=`${total/100n}.${String(total%100n).padStart(2,'0')}`;
          }
          const txId = old?.id || String(state.next++);
          const splits = b.transactions.map((s, index) => {
            const prev = old?.attributes.transactions.find(t => t.transaction_journal_id === String(s.transaction_journal_id)) || old?.attributes.transactions[index] || {};
            const split = { ...prev, ...s, transaction_journal_id: prev.transaction_journal_id || String(state.next++), reconciled: false };
            for (const side of ['source', 'destination']) {
              const idKey = `${side}_id`, nameKey = `${side}_name`;
              // A supplied endpoint overrides its stored counterpart; never match a stale name or ID.
              const byId = value => state.accounts.find(a => a.id === String(value));
              const byName = value => state.accounts.find(a => a.attributes.name === value);
              let account;
              if (Object.hasOwn(s, idKey)) {
                account = byId(s[idKey]);
                if (!account) delete split[nameKey];
              } else if (Object.hasOwn(s, nameKey)) {
                if(s[nameKey]===''&&((side==='source'&&split.type==='deposit')||(side==='destination'&&split.type==='withdrawal'))){
                  account=state.accounts.find(a=>a.attributes.type==='cash');
                  if(!account){account=row('accounts',state.next++,{...state.accounts[0].attributes,name:'Cash account',type:'cash',account_role:null,include_net_worth:false,current_balance:'0.00'});state.accounts.push(account);}
                }else account = byName(s[nameKey]);
                if (!account) delete split[idKey];
              } else {
                account = split[idKey] == null ? byName(split[nameKey]) : byId(split[idKey]);
              }
              if (account) { split[idKey] = account.id; split[nameKey] = account.attributes.name; if(account.attributes.type==='cash'||prev[`${side}_type`]==='Cash account')split[`${side}_type`]=account.attributes.type==='cash'?'Cash account':account.attributes.type; }
            }
            for (const prefix of ['', 'foreign_']) {
              const c = state.currencies.find(c => c.attributes.code === split[`${prefix}currency_code`]);
              if (c) { split[`${prefix}currency_symbol`] = c.attributes.symbol; split[`${prefix}currency_decimal_places`] = c.attributes.decimal_places; }
            }
            split.bill_name = state.bills.find(x => x.id === split.bill_id)?.attributes.name ?? null;
            delete split.piggy_bank_id;
            split.tags ??= [];
            return split;
          });
          const item = row('transactions', txId, { group_title: b.group_title ?? old?.attributes.group_title ?? null, transactions: splits });
          if(goal){goal.attributes.current_amount=allocation;goal.attributes.accounts[0].current_amount=allocation;state.goalEvents.push(row('piggy_bank_events',state.next++,{amount:splits[0].amount,currency_code:splits[0].currency_code,transaction_group_id:txId,transaction_journal_id:splits[0].transaction_journal_id,piggy_bank_id:goal.id}));}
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
