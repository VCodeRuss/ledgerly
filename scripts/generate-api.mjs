import { mkdir, readFile, writeFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";
import { parse } from "yaml";

const url = "https://raw.githubusercontent.com/firefly-iii/api-docs/v6.7.8/dist/firefly-iii-v6.7.8-v1.yaml";
const output = new URL("../lib/firefly/generated/", import.meta.url);
await mkdir(output, { recursive: true });
const schemaFile = new URL("firefly-v6.7.8.yaml", output);
const local = process.argv[2];
const text = local ? await readFile(local, "utf8") : await (async () => {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`OpenAPI download failed: ${response.status}`);
  return response.text();
})();
const document = parse(text);
if (document?.info?.version !== "v6.7.8" || !document.paths?.["/v1/about"]?.get || !document.paths?.["/v1/about/user"]?.get) {
  throw new Error("Expected the official Firefly III v6.7.8 v1 schema.");
}
const ast = await openapiTS(document);
const types = astToString(ast);
// Only financial API areas are exposed; admin/configuration/webhook endpoints are not.
const roots = new Set(["accounts", "transactions", "categories", "tags", "budgets", "available-budgets", "bills", "recurrences", "piggy-banks", "rules", "rule-groups", "summary", "chart", "insight", "autocomplete", "currencies", "search"]);
const operations = [];
for (const [path, item] of Object.entries(document.paths)) {
  const root = path.split("/")[2];
  if (!path.startsWith("/v1/")) continue;
  if (!roots.has(root) && !["/v1/about", "/v1/about/user", "/v1/data/export/transactions"].includes(path)) continue;
  for (const method of ["get", "post", "put", "delete"]) {
    if (!item[method]) continue;
    // GET-based actions with possible side effects are not exposed in this task.
    if (method === "get" && /\/(trigger|test|run|execute)(\/|$)/i.test(path)) continue;
    if (["about", "currencies", "data", "summary", "chart", "insight", "autocomplete", "search"].includes(root) && method !== "get") continue;
    operations.push({ path, method: method.toUpperCase() });
  }
}
await writeFile(schemaFile, text);
await writeFile(new URL("schema.d.ts", output), types);
await writeFile(new URL("operations.json", output), `${JSON.stringify(operations, null, 2)}\n`);
console.log(`Generated Firefly III v6.7.8 types and ${operations.length} proxy operations.`);
