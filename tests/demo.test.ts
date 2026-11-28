import { describe, expect, it } from "vitest";
import { demoOrigin } from "@/mocks/handlers";

const read = async (path: string) => {
  const response = await fetch(`${demoOrigin}/${path}`);
  expect(response.status).toBe(200);
  return response.json();
};

describe("T0.2 demo fixtures", () => {
  it("has six accounts and thirty transactions across three months", async () => {
    expect((await read("accounts")).data).toHaveLength(6);
    const { data } = await read("transactions");
    expect(data).toHaveLength(30);
    const dates = data.map((row: { attributes: { transactions: { date: string; amount: string }[] } }) => {
      const split = row.attributes.transactions[0];
      expect(split.amount).toMatch(/^\d+\.\d{2}$/);
      return split.date.slice(0, 7);
    });
    expect(new Set(dates).size).toBe(3);
  });
  it("paginates transaction responses", async () => {
    const { data, meta } = await read("transactions?page=2&limit=10");
    expect(data).toHaveLength(10);
    expect(meta.pagination).toMatchObject({ total: 30, current_page: 2, total_pages: 3 });
  });
  it("includes budgets, limits, subscriptions and a goal", async () => {
    expect((await read("budgets")).data).toHaveLength(3);
    expect((await read("budgets/1/limits")).data).toHaveLength(3);
    expect((await read("bills")).data).toHaveLength(2);
    expect((await read("piggy-banks")).data).toHaveLength(1);
  });
});
