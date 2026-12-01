import { describe, expect, it } from "vitest";
import { allowedOperation, normalizedPath, reviewedProxyOperations } from "@/lib/firefly/proxy";

describe("Reviewed runtime proxy policy", () => {
  it("pins the reviewed method and path snapshot; any new permission requires review", () => {
    expect([...reviewedProxyOperations].sort()).toMatchInlineSnapshot(`
      [
        "DELETE /v1/bills/{id}",
        "DELETE /v1/budgets/{id}",
        "DELETE /v1/budgets/{id}/limits/{id}",
        "DELETE /v1/categories/{id}",
        "DELETE /v1/currencies/{code}",
        "DELETE /v1/piggy-banks/{id}",
        "DELETE /v1/recurrences/{id}",
        "DELETE /v1/rule-groups/{id}",
        "DELETE /v1/rules/{id}",
        "DELETE /v1/tags/{id}",
        "DELETE /v1/transaction-links/{id}",
        "DELETE /v1/transactions/{id}",
        "GET /v1/accounts",
        "GET /v1/accounts/{id}",
        "GET /v1/accounts/{id}/transactions",
        "GET /v1/autocomplete/transactions",
        "GET /v1/bills",
        "GET /v1/bills/{id}",
        "GET /v1/bills/{id}/transactions",
        "GET /v1/budgets",
        "GET /v1/budgets/{id}",
        "GET /v1/budgets/{id}/limits",
        "GET /v1/budgets/{id}/limits/{id}",
        "GET /v1/categories",
        "GET /v1/currencies",
        "GET /v1/insight/expense/category",
        "GET /v1/insight/expense/no-category",
        "GET /v1/insight/expense/total",
        "GET /v1/insight/income/total",
        "GET /v1/link-types",
        "GET /v1/piggy-banks",
        "GET /v1/piggy-banks/{id}",
        "GET /v1/piggy-banks/{id}/events",
        "GET /v1/preferences/convert_to_primary",
        "GET /v1/recurrences",
        "GET /v1/recurrences/{id}",
        "GET /v1/rule-groups",
        "GET /v1/rule-groups/{id}",
        "GET /v1/rule-groups/{id}/rules",
        "GET /v1/rules",
        "GET /v1/rules/{id}",
        "GET /v1/rules/{id}/test",
        "GET /v1/search/accounts",
        "GET /v1/search/transactions",
        "GET /v1/summary/basic",
        "GET /v1/tags",
        "GET /v1/transaction-journals/{id}/links",
        "GET /v1/transaction-links/{id}",
        "GET /v1/transactions",
        "GET /v1/transactions/{id}",
        "GET /v1/transactions/{id}/piggy-bank-events",
        "POST /v1/accounts",
        "POST /v1/bills",
        "POST /v1/budgets",
        "POST /v1/budgets/{id}/limits",
        "POST /v1/categories",
        "POST /v1/currencies",
        "POST /v1/currencies/{code}/disable",
        "POST /v1/currencies/{code}/enable",
        "POST /v1/currencies/{code}/primary",
        "POST /v1/piggy-banks",
        "POST /v1/recurrences",
        "POST /v1/rule-groups",
        "POST /v1/rules",
        "POST /v1/rules/{id}/trigger",
        "POST /v1/tags",
        "POST /v1/transaction-links",
        "POST /v1/transactions",
        "PUT /v1/accounts/{id}",
        "PUT /v1/bills/{id}",
        "PUT /v1/budgets/{id}",
        "PUT /v1/budgets/{id}/limits/{id}",
        "PUT /v1/categories/{id}",
        "PUT /v1/currencies/{code}",
        "PUT /v1/piggy-banks/{id}",
        "PUT /v1/recurrences/{id}",
        "PUT /v1/rule-groups/{id}",
        "PUT /v1/rules/{id}",
        "PUT /v1/tags/{id}",
        "PUT /v1/transactions/{id}",
      ]
    `);
    expect(new Set(reviewedProxyOperations).size).toBe(reviewedProxyOperations.length);
  });

  it("allows each reviewed operation and rejects malformed numeric identifiers and currency codes", () => {
    for (const operation of reviewedProxyOperations) {
      const [method, route] = operation.split(" ");
      const parts = route.split("/").slice(2);
      const sample = parts.map(part => part === "{id}" ? "123" : part === "{code}" ? "PHP" : part);
      expect(allowedOperation(sample, method), operation).toBe(true);
      for (const [index, part] of parts.entries()) {
        const invalid = part === "{id}" ? ["not-an-id", "-1", "+1", "1.5", "1e3", "123abc", "delete"] :
          part === "{code}" ? ["php", "PHP1", "123", "AB", "ABCD"] : [];
        for (const value of invalid) {
          const candidate = [...sample]; candidate[index] = value;
          expect(allowedOperation(candidate, method), `${operation}: ${value}`).toBe(false);
        }
      }
    }
  });

  it("denies unreviewed destructive, bulk, administrative and wildcard routes", () => {
    const denied = [
      ["DELETE", "accounts/123"], ["POST", "recurrences/123/trigger"],
      ["POST", "rule-groups/123/trigger"], ["POST", "data/bulk/transactions"],
      ["DELETE", "transactions"], ["PUT", "preferences/convert_to_primary"],
      ["GET", "preferences/anything_else"], ["GET", "exchange-rates/USD/PHP/2025-01-02"],
      ["GET", "accounts/not-an-id"], ["GET", "rules/validate-expression"],
      ["DELETE", "tags/some-name"], ["PUT", "budgets/1/limits/not-an-id"],
      ["GET", "about"], ["GET", "about/user"], ["PATCH", "accounts/123"],
      ["HEAD", "accounts/123"], ["OPTIONS", "accounts/123"],
    ];
    for (const [method, path] of denied) expect(allowedOperation(path.split("/"), method), `${method} ${path}`).toBe(false);
    for (const value of ["..", "%2e%2e", "a/b", "a\\b", "1\n"]) expect(normalizedPath(["accounts", value])).toBeNull();
  });
});
