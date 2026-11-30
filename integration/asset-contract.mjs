// M1.1 pre-implementation contract probe. Called only by the guarded harness.
// All writes target newly created synthetic accounts, never the M0.3 fixture.
import { randomBytes } from 'node:crypto';
import { money } from './seed.mjs';

const roles = ['defaultAsset', 'savingAsset', 'sharedAsset', 'cashWalletAsset', 'ccAsset'];
const opening = '2025-01-01T12:00:00+08:00';
const payment = '2026-11-15T12:00:00+08:00';
const nextPayment = '2026-11-22T12:00:00+08:00';
const identityFields = ['type','currency_code','opening_balance','opening_balance_date'];
const editable = ['name','active','include_net_worth','account_role','credit_card_type','monthly_payment_date','iban','bic','account_number','virtual_balance','notes','order'];
const decimalFields = new Set(['virtual_balance','opening_balance','current_balance']);
const dateFields = new Set(['monthly_payment_date','opening_balance_date']);
const blank = x => x === null || x === undefined || x === '';
function equivalent(key, actual, expected) {
  if (blank(actual) && blank(expected)) return true;
  if (blank(actual) || blank(expected)) return false;
  if (decimalFields.has(key)) {
    try { money(actual, expected, key); return true; } catch { return false; }
  }
  if (dateFields.has(key)) return typeof actual === 'string' && typeof expected === 'string' && actual.slice(0,10) === expected.slice(0,10);
  return actual === expected;
}
function differences(actual, expected, keys = Object.keys(expected)) {
  return keys.filter(k => !equivalent(k, actual[k], expected[k]));
}
const safeError = e => {
  const m = String(e?.message ?? '').match(/HTTP \d{3}/);
  return m ? m[0] : 'request or response validation failed';
};
export async function probeAssetContract(api, { log = console.log, nonce = randomBytes(5).toString('hex') } = {}) {
  if (!/^[a-f0-9]{10}$/.test(nonce)) throw new Error('Invalid probe identifier');
  const prefix = `Parity M11 ${nonce} `;
  const results = [];
  const created = [];
  const record = (label, issues = []) => {
    results.push({label, issues});
    log(`${issues.length ? 'REVIEW' : 'PASS'}: ${label}${issues.length ? ' — ' + issues.join('; ') : ''}`);
  };
  const read = async id => {
    if (!created.includes(id)) throw new Error('Refusing to read an unknown probe account');
    const data = (await api(`accounts/${id}`))?.data;
    if (String(data?.id) !== id || !data.attributes?.name?.startsWith(prefix)) throw new Error('Unexpected probe account identity');
    return data.attributes;
  };
  async function create(label, extra = {}) {
    const payload = {name:prefix+label,type:'asset',currency_code:'PHP',account_role:'defaultAsset',active:true,include_net_worth:false,opening_balance:'12.34',opening_balance_date:opening,...extra};
    const data = (await api('accounts','POST',payload))?.data;
    if (typeof data?.id !== 'string' || !/^\d+$/.test(data.id) || created.includes(data.id)) throw new Error('Missing or repeated probe account ID');
    created.push(data.id);
    const actual = await read(data.id);
    record(`Create ${label}`,differences(actual,payload).map(k=>`not round-tripped: ${k}`));
    return data.id;
  }
  async function attempt(label, work) {
    try { return await work(); } catch (e) { record(label,[safeError(e)]); return null; }
  }
  async function update(id,label,changes,{allow=[],expected=changes}={}) {
    const before = await read(id);
    // Match the already-shipped Ledgerly update request shape. Deliberately omit type
    // and all unrelated optional fields, while retaining required existing controls.
    const body = { name:before.name,active:before.active,include_net_worth:before.include_net_worth,...changes };
    await api(`accounts/${id}`,'PUT',body);
    const after = await read(id);
    const preserve = [...identityFields,...editable,'current_balance'].filter(k=>!Object.hasOwn(changes,k)&&!allow.includes(k));
    const issues = [...differences(after,expected).map(k=>`not round-tripped: ${k}`),...differences(after,before,preserve).map(k=>`unrelated field changed: ${k}`)];
    record(label,issues);
    return {before,after,issues};
  }
  // Verify combined creation; if Firefly rejects it, continue with individual field
  // mutations on a basic account so one bad field does not hide the other results.
  const metadata = {iban:'GB82WEST12345698765432',bic:'WESTGB2L',account_number:'0001234567',virtual_balance:'5.67',notes:'Synthetic opening note',order:7};
  let base = await attempt('Create asset with metadata',()=>create('metadata',metadata));
  if (!base) base = await attempt('Create basic asset',()=>create('basic'));
  if (base) {
    for (const [key,value] of Object.entries({iban:'DE89370400440532013000',bic:'WESTGB2LXXX',account_number:'0007654321',virtual_balance:'-2.50',notes:'Synthetic edited note',order:8})) {
      const result = await attempt(`Edit ${key}`,()=>update(base,`Edit ${key}`,{[key]:value},{allow:key==='virtual_balance'?['current_balance']:[]}));
      if (key==='virtual_balance' && result) log(`INFO: Virtual balance changed current_balance: ${equivalent('current_balance',result.before.current_balance,result.after.current_balance)?'no':'yes'}`);
    }
    await attempt('Rename without losing metadata',()=>update(base,'Rename without losing metadata',{name:prefix+'renamed'}));
    await attempt('Include in net worth',()=>update(base,'Include in net worth',{include_net_worth:true}));
    await attempt('Exclude from net worth',()=>update(base,'Exclude from net worth',{include_net_worth:false}));
    await attempt('Archive',()=>update(base,'Archive',{active:false}));
    await attempt('Restore',()=>update(base,'Restore',{active:true}));
    for (const key of ['iban','bic','account_number','notes']) {
      const result = await attempt(`Clear ${key} with null`,()=>update(base,`Clear ${key} with null`,{[key]:null}));
      if (!result || result.issues.some(x=>x===`not round-tripped: ${key}`)) await attempt(`Clear ${key} with empty string`,()=>update(base,`Clear ${key} with empty string`,{[key]:''}));
    }
  }
  // Create each native role independently, then test changes on a dedicated account.
  let roleAccount = null;
  for (const role of roles) {
    const extra = role==='ccAsset'?{account_role:role,credit_card_type:'monthlyFull',monthly_payment_date:payment}:{account_role:role,...(role==='cashWalletAsset'?{active:false}:{})};
    const id = await attempt(`Create role ${role}`,()=>create(`role ${role}`,extra));
    if (role==='defaultAsset') roleAccount=id;
  }
  if (roleAccount) {
    for (const role of roles.slice(1)) {
      const changes=role==='ccAsset'?{account_role:role,credit_card_type:'monthlyFull',monthly_payment_date:payment}:{account_role:role};
      await attempt(`Change role to ${role}`,()=>update(roleAccount,`Change role to ${role}`,changes,{allow:['credit_card_type','monthly_payment_date']}));
    }
    const role = await read(roleAccount);
    if (role.account_role==='ccAsset') {
      // Send the existing role/type alongside the new payment date; verify if required.
      await attempt('Edit credit-card payment date',()=>update(roleAccount,'Edit credit-card payment date',{account_role:'ccAsset',credit_card_type:'monthlyFull',monthly_payment_date:nextPayment}));
      await attempt('Rename credit card without losing payment details',()=>update(roleAccount,'Rename credit card without losing payment details',{name:prefix+'card renamed'}));
      await attempt('Change credit card to general asset',()=>update(roleAccount,'Change credit card to general asset',{account_role:'defaultAsset'},{allow:['credit_card_type','monthly_payment_date']}));
      const changed=await read(roleAccount);
      log(`INFO: After role change, credit-card metadata remains: ${blank(changed.credit_card_type)&&blank(changed.monthly_payment_date)?'no':'yes'}`);
    } else record('Edit credit-card payment date',['role transition did not produce a credit-card account']);
  }
  // No delete calls: probe accounts remain in the disposable environment, uniquely
  // named for inspection. The existing harness can remove its entire owned project.
  const passed=results.filter(r=>!r.issues.length).length;
  log(`M1.1 contract: ${passed}/${results.length} checks passed; ${created.length} synthetic accounts created.`);
  return {results,passed,created:created.length};
}
