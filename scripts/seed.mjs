import { readFile } from "node:fs/promises";

// Only intended for the isolated development instance, never a personal ledger.
if (process.env.CONFIRM_DEV_SEED !== "1" || !process.env.FIREFLY_TOKEN) {
  console.error("Set CONFIRM_DEV_SEED=1 and FIREFLY_TOKEN for the new local dev user.");
  process.exit(1);
}
const base = "http://127.0.0.1:8080/api/v1";
const fixtures = JSON.parse(await readFile(new URL("../mocks/fixtures.json", import.meta.url), "utf8"));
const legacyPrefix = "Ledgerly demo: ";
const resuming = process.argv.includes("--resume-goal");
const prefix = resuming && !process.argv.includes("--natural-names") ? legacyPrefix : "";
async function api(path, payload) {
  const response = await fetch(`${base}/${path}`, {
    method: payload === undefined ? "GET" : "POST",
    headers: { Accept: "application/json", Authorization: `Bearer ${process.env.FIREFLY_TOKEN}`, "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`);
  return response.json();
}
const post = async (path, payload) => (await api(path, payload)).data.id;

async function listAll(path) {
  const rows = [];
  for (let page = 1; ; page++) {
    const result = await api(`${path}?limit=50&page=${page}`);
    rows.push(...result.data);
    const last = result.meta.pagination.total_pages;
    if (page >= last) return rows;
  }
}
async function createGoal(accountId) {
  const goal = fixtures["piggy-banks"][0].attributes;
  const name = prefix + goal.name;
  const matches = (await listAll("piggy-banks")).filter(row => row.attributes.name === name);
  if (matches.length > 1) throw new Error("Multiple matching goals; inspect Firefly III manually.");
  if (matches.length === 1) {
    console.log(`Goal already exists (ID ${matches[0].id}); no duplicate created.`);
    return;
  }
  const id = await post("piggy-banks", {
    name, target_amount: goal.target_amount, start_date: goal.start_date,
    target_date: goal.target_date, transaction_currency_code: goal.currency_code,
    accounts: [{ account_id: accountId, current_amount: goal.current_amount }],
  });
  console.log(`Savings goal created (ID ${id}): ${name}.`);
}
async function resumeGoal() {
  const accounts = await listAll("accounts");
  const ids = new Map();
  for (const row of fixtures.accounts) {
    const matches = accounts.filter(a => a.attributes.name === prefix + row.attributes.name && a.attributes.type === row.attributes.type);
    if (matches.length !== 1) throw new Error(`Expected exactly one seeded account: ${row.attributes.name}`);
    ids.set(row.id, matches[0].id);
    if (row.id === "2" && matches[0].attributes.currency_code !== fixtures["piggy-banks"][0].attributes.currency_code) {
      throw new Error("Seeded savings account currency does not match the goal.");
    }
  }
  for (const path of ["budgets", "bills"]) {
    const existing = await listAll(path);
    for (const row of fixtures[path]) {
      if (existing.filter(a => a.attributes.name === prefix + row.attributes.name).length !== 1) {
        throw new Error(`Missing or duplicate seeded record: ${path}/${row.attributes.name}`);
      }
    }
  }
  const transactions = await api("transactions?limit=1&page=1");
  if (transactions.meta.pagination.total < fixtures.transactions.length) throw new Error("Too few transactions; inspect the partial seed before proceeding.");
  console.log("Existing demo accounts, budgets, and subscriptions found.");
  console.log(`Firefly III reports ${transactions.meta.pagination.total} transaction groups (may include opening balances).`);
  await createGoal(ids.get("2"));
  console.log("Goal recovery complete. Existing records were not recreated.");
}

try {
  if (process.argv.includes("--resume-goal")) {
    await resumeGoal();
  } else {
    // Refuse to seed over an existing demo or any existing transactions.
    const existing = await api("accounts?limit=50&page=1");
    if (existing.meta.pagination.total_pages > 1 || existing.data.some(row => row.attributes.name.startsWith(legacyPrefix) || fixtures.accounts.some(a => a.attributes.name === row.attributes.name))) {
      throw new Error("Existing demo or too many accounts. Use a fresh dedicated dev user.");
    }
    const transactions = await api("transactions?limit=1&page=1");
    if (transactions.meta.pagination.total > 0) throw new Error("Existing transactions found. Use an empty dedicated dev user.");
    // Reject natural-name collisions before any writes, including partially seeded runs.
    for (const path of ["budgets", "bills", "piggy-banks"]) {
      const existingRows = await listAll(path);
      if (existingRows.some(row => row.attributes.name.startsWith(legacyPrefix) || fixtures[path].some(a => a.attributes.name === row.attributes.name))) {
        throw new Error("Existing seed records found. Use a fresh dedicated dev user.");
      }
    }
    const ids = new Map();
    for (const row of fixtures.accounts) {
      const a = row.attributes;
      const body = { name: prefix + a.name, type: a.type, active: true, currency_code: a.currency_code };
      if (a.type === "asset") Object.assign(body, { account_role: a.account_role, opening_balance: a.opening_balance, opening_balance_date: a.opening_balance_date });
      ids.set(row.id, await post("accounts", body));
    }
    const budgets = new Map();
    for (const row of fixtures.budgets) {
      const id = await post("budgets", { name: prefix + row.attributes.name, active: true });
      budgets.set(row.id, id);
      for (const limit of fixtures.limits[row.id]) {
        const { amount, start, end, currency_code } = limit.attributes;
        await post(`budgets/${id}/limits`, { amount, start, end, currency_code });
      }
    }
    const bills = new Map();
    for (const row of fixtures.bills) {
      const { name, amount_min, amount_max, date, repeat_freq, skip, active, currency_code } = row.attributes;
      bills.set(row.id, await post("bills", { name: prefix + name, amount_min, amount_max, date, repeat_freq, skip, active, currency_code }));
    }
    for (const row of [...fixtures.transactions].reverse()) {
      const a = row.attributes.transactions[0];
      const split = { type: a.type, date: a.date, amount: a.amount, description: a.description, currency_code: a.currency_code,
        source_id: ids.get(a.source_id), destination_id: ids.get(a.destination_id) };
      if (a.category_name) split.category_name = a.category_name;
      if (a.budget_id) split.budget_id = budgets.get(a.budget_id);
      if (a.bill_id) split.bill_id = bills.get(a.bill_id);
      await post("transactions", { apply_rules: false, fire_webhooks: false, transactions: [split] });
    }
    await createGoal(ids.get("2"));
    console.log("Seed complete: 6 accounts, 30 transactions, 3 budgets, 9 limits, 2 subscriptions, 1 goal.");
  }
} catch (error) {
  console.error("Seed failed:", error.message);
  console.error("Partial records may exist. Do not rerun the full seed on this user.");
  process.exitCode = 1;
}
