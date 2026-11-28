import { describe, expect, it, vi } from "vitest";
import { currencyState, validateCurrencyChange, currencyChangeApplied, currencyActionRoute, definitionBody, definitionDraft, canDeleteDefinition, validateDefinitionDeletion } from "@/lib/firefly/currency-management-model";
import { allowedOperation, forward } from "@/lib/firefly/proxy";
import { formatMoney } from "@/lib/money/format";
import type { Currency } from "@/lib/firefly/mappers";
const currencies: Currency[] = [
  { id: "1", code: "EUR", name: "Euro", symbol: "€", decimalPlaces: 2, primary: true, enabled: true },
  { id: "2", code: "USD", name: "US Dollar", symbol: "$", decimalPlaces: 2, primary: false, enabled: true },
  { id: "3", code: "PHP", name: "Philippine Peso", symbol: "₱", decimalPlaces: 2, primary: false, enabled: false },
];
const auth = { base: "http://firefly:8080", token: "fixture-token-only" };

describe("Currency management", () => {
  it("separates enabled currencies from the primary and disabled currencies", () => {
    expect(currencyState(currencies).primary.code).toBe("EUR");
    expect(currencyState(currencies).enabled.map(c => c.code)).toEqual(["EUR", "USD"]);
    expect(validateCurrencyChange(currencies, { code: "PHP", action: "enable" }).code).toBe("PHP");
  });
  it("blocks disabling primary and selecting disabled currencies as primary", () => {
    expect(() => validateCurrencyChange(currencies, { code: "EUR", action: "disable" })).toThrow(/primary/);
    expect(() => validateCurrencyChange(currencies, { code: "PHP", action: "primary" })).toThrow(/Enable/);
    expect(() => validateCurrencyChange(currencies, { code: "GBP", action: "enable" })).toThrow(/supported/);
  });
  it("rejects ambiguous or missing backend status", () => {
    expect(() => currencyState(currencies.map(c => ({ ...c, primary: false })))).toThrow(/inconsistent/);
    expect(() => currencyState(currencies.map(c => ({ ...c, primary: true })))).toThrow(/inconsistent/);
    expect(() => currencyState([...currencies, currencies[0]])).toThrow(/inconsistent/);
    expect(() => currencyState(currencies.map(c => ({ ...c, enabled: null })))).toThrow(/inconsistent/);
  });
  it("verifies enabled and primary states separately", () => {
    const enabled = currencies.map(c => c.code === "PHP" ? { ...c, enabled: true } : c);
    expect(currencyChangeApplied(enabled, { code: "PHP", action: "enable" })).toBe(true);
    expect(currencyChangeApplied(enabled, { code: "PHP", action: "primary" })).toBe(false);
    const changed = enabled.map(c => ({ ...c, primary: c.code === "PHP" }));
    expect(currencyChangeApplied(changed, { code: "PHP", action: "primary" })).toBe(true);
    expect(currencyChangeApplied(changed, { code: "EUR", action: "disable" })).toBe(false);
  });
  it("exposes exact currency state and definition operations", () => {
    for (const action of ["enable", "disable", "primary"]) {
      expect(currencyActionRoute(["currencies", "PHP", action])).toBe(true);
      expect(allowedOperation(["currencies", "PHP", action], "POST")).toBe(true);
    }
    for (const route of [["currencies"], ["currencies", "PHP"], ["currencies", "PHP", "delete"], ["currencies", "../", "primary"], ["currencies", "PHP", "primary", "extra"]]) {
      expect(currencyActionRoute(route)).toBe(false);
      expect(allowedOperation(route, "POST")).toBe(route.length === 1);
    }
    expect(allowedOperation(["currencies", "PHP"], "PUT")).toBe(true);
    expect(allowedOperation(["currencies", "PHP"], "DELETE")).toBe(true);
    expect(allowedOperation(["currencies", "../"], "DELETE")).toBe(false);
    expect(allowedOperation(["currencies", "PHP", "extra"], "PUT")).toBe(false);
  });
  it("supplies JSON for bodyless currency POSTs and preserves authorization", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 204 }));
    try {
      for (const action of ["enable", "disable", "primary"]) {
        const route = ["currencies", "PHP", action];
        const result = await forward(new Request(`http://127.0.0.1:3001/api/ff/${route.join("/")}`, { method: "POST" }), route, auth);
        expect(result.status).toBe(204);
      }
      expect(send).toHaveBeenCalledTimes(3);
      for (const [target, init] of send.mock.calls) {
        expect(target).toMatch(/\/api\/v1\/currencies\/PHP\/(enable|disable|primary)$/);
        expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
        expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${auth.token}`);
        expect(new TextDecoder().decode(init?.body as ArrayBuffer)).toBe("{}");
      }
    } finally { send.mockRestore(); }
  });
  it("preserves server conflicts and rejects non-JSON payloads", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}, { status: 409 }));
    const route = ["currencies", "EUR", "disable"], url = `http://127.0.0.1:3001/api/ff/${route.join("/")}`;
    try {
      expect((await forward(new Request(url, { method: "POST" }), route, auth)).status).toBe(409);
      expect((await forward(new Request(url, { method: "POST", body: "not JSON" }), route, auth)).status).toBe(415);
      expect(send).toHaveBeenCalledTimes(1);
    } finally { send.mockRestore(); }
  });
});

describe("Custom currency definitions", () => {
  const draft = {code:"xlt",name:"Ledgerly test credits",symbol:"L¤",decimalPlaces:"8"};
  const custom: Currency = {id:"4",code:"XLT",name:draft.name,symbol:draft.symbol,decimalPlaces:8,enabled:false,primary:false};
  it("creates enabled definitions without switching primary", () => {
    expect(definitionBody(currencies,{action:"create",draft})).toEqual({code:"XLT",name:draft.name,symbol:"L¤",decimal_places:8,enabled:true});
  });
  it("enforces the actual backend precision limits and compatible code format", () => {
    for(const decimalPlaces of ["-1","13","1.5",""]) expect(()=>definitionBody(currencies,{action:"create",draft:{...draft,decimalPlaces}})).toThrow(/precision/);
    expect(definitionBody(currencies,{action:"create",draft:{...draft,decimalPlaces:"12"}})).toMatchObject({decimal_places:12});
    expect(()=>definitionBody(currencies,{action:"create",draft:{...draft,code:"LONG"}})).toThrow(/three-letter/);
  });
  it("rejects duplicate codes, names and symbols", () => {
    for(const field of [{code:"USD"},{name:"euro"},{symbol:"$"}]) expect(()=>definitionBody(currencies,{action:"create",draft:{...draft,...field}})).toThrow(/already in use/);
  });
  it("edits only name and symbol and rejects changes to code and precision", () => {
    const original = currencies[1], base = definitionDraft(original);
    expect(definitionBody(currencies,{action:"edit",original,draft:{...base,name:"US Dollar test"}})).toEqual({name:"US Dollar test",symbol:"$"});
    expect(()=>definitionBody(currencies,{action:"edit",original,draft:{...base,decimalPlaces:"8"}})).toThrow(/cannot be changed/);
    expect(()=>definitionBody(currencies,{action:"edit",original,draft:{...base,code:"XLT"}})).toThrow(/cannot be changed/);
  });
  it("detects stale definition snapshots", () => {
    expect(()=>definitionBody(currencies,{action:"edit",original:{...currencies[1],name:"Old name"},draft:definitionDraft(currencies[1])})).toThrow(/changed/);
  });
  it("blocks deleting enabled, primary and recognized currencies, and requires exact confirmation", () => {
    expect(canDeleteDefinition(custom)).toBe(true);
    expect(canDeleteDefinition({...custom,enabled:true})).toBe(false);
    expect(canDeleteDefinition(currencies[2])).toBe(false);
    expect(()=>validateDefinitionDeletion([...currencies,custom],{action:"delete",original:custom,confirmation:"xlt"})).toThrow(/exact/);
    expect(validateDefinitionDeletion([...currencies,custom],{action:"delete",original:custom,confirmation:"XLT"})).toEqual(custom);
  });
  it("displays custom symbols and exact decimal strings", () => {
    expect(formatMoney("9007199254740993.12345678","XLT",8,"en-US","L¤")).toContain("9,007,199,254,740,993.12345678");
    expect(formatMoney("1.25","XLT",8,"en-US","L¤")).toContain("L¤");
    expect(formatMoney("1.25","USD",2)).toBe("$1.25");
  });
});

it("forwards definition JSON and preserves an administrator refusal", async () => {
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({message:"Forbidden"}, {status:403}));
  try {
    const body = JSON.stringify({code:"XLT",name:"Ledgerly test credits",symbol:"L¤",decimal_places:8,enabled:true});
    const route = ["currencies"];
    const result = await forward(new Request("http://127.0.0.1:3001/api/ff/currencies",{method:"POST",headers:{"Content-Type":"application/json"},body}),route,auth);
    expect(result.status).toBe(403);
    expect(send).toHaveBeenCalledTimes(1);
    expect(new TextDecoder().decode(send.mock.calls[0][1]?.body as ArrayBuffer)).toBe(body);
    expect(new Headers(send.mock.calls[0][1]?.headers).get("authorization")).toBe(`Bearer ${auth.token}`);
  } finally { send.mockRestore(); }
});
