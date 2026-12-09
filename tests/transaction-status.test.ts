import { beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapTransaction } from "../lib/firefly/mappers";
import { changeTransaction } from "../lib/firefly/transactions-api";
import { metadataBody } from "../lib/firefly/transactions-model";
import { splitAccountName } from "../lib/firefly/transaction-display";
const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("../lib/firefly/client", () => ({ createFireflyClient: () => api }));
const raw=fixtures.transactions[0];
const sample=mapTransaction(raw);
function returned(type: string, reconciled: boolean) {
  return { ...raw, attributes: { ...raw.attributes, transactions: raw.attributes.transactions.map(s => ({...s,type,reconciled})) } };
}
beforeEach(()=>{vi.resetAllMocks();});
describe("transaction read-only safeguards",()=>{
  it.each([["withdrawal",true],["opening balance",false],["reconciliation",false],["liability credit",false],["liability debit",false]] as const)("blocks fresh %s (reconciled %s) before any write",async(type,reconciled)=>{
    api.GET.mockResolvedValue({data:{data:returned(type,reconciled)},response:new Response(null,{status:200})});
    for(const action of [{kind:"delete"},{kind:"tag",tag:"keep"},{kind:"category",categoryId:"1"}] as const)await expect(changeTransaction(raw.id,action)).rejects.toThrow(/read-only/);
    expect(api.GET).toHaveBeenCalledTimes(3);expect(api.PUT).not.toHaveBeenCalled();expect(api.DELETE).not.toHaveBeenCalled();
  });
  it("does not block ordinary deletion",async()=>{
    api.GET.mockResolvedValue({data:{data:returned("withdrawal",false)},response:new Response(null,{status:200})});
    api.DELETE.mockResolvedValue({response:new Response(null,{status:204})});
    await changeTransaction(raw.id,{kind:"delete"});expect(api.DELETE).toHaveBeenCalledTimes(1);
  });
  it("does not build metadata mutations for a group with a reconciled sibling",()=>{
    const g={...sample,title:"Group",splits:[sample.splits[0],{...sample.splits[0],journalId:"999",reconciled:true}]};
    expect(()=>metadataBody(g,{kind:"category",categoryId:"1",journalId:sample.splits[0].journalId!})).toThrow(/Reconciled/);
  });
  it("shows (cash) for the cash account's stored name",()=>{
    expect(splitAccountName(sample.splits[0],"destination")).toBe(sample.splits[0].destination.name);
    const rawCash={...raw,attributes:{...raw.attributes,transactions:raw.attributes.transactions.map(s=>({...s,destination_type:"Cash account",destination_name:"Cash account"}))}};
    const cash=mapTransaction(rawCash);
    expect(cash.splits[0].destination.name).toBe("Cash account");
    expect(splitAccountName(cash.splits[0],"destination")).toBe("(cash)");
    expect(splitAccountName(cash.splits[0],"source")).toBe(cash.splits[0].source.name);
  });
});

// PR.4a-R2: the label is presentation only; never identify cash by name.
describe("cash counterparty presentation",()=>{
  it.each(["cash","Cash account"])("labels both sides by %s type without changing stored identity",type=>{
    const s=sample.splits[0];
    const split={...s,sourceType:type,destinationType:type,source:{...s.source,name:"Renamed internal"},destination:{...s.destination,name:"Other stored name"}};
    expect(splitAccountName(split,"source")).toBe("(cash)");
    expect(splitAccountName(split,"destination")).toBe("(cash)");
    expect(split.source.name).toBe("Renamed internal");
    expect(split.destination.name).toBe("Other stored name");
  });
  it("retains ordinary cash wallet and named peers, including missing names",()=>{
    const s=sample.splits[0];
    expect(splitAccountName({...s,sourceType:"Asset account",source:{...s.source,name:"Cash wallet"}},"source")).toBe("Cash wallet");
    expect(splitAccountName({...s,destinationType:"Expense account",destination:{...s.destination,name:"Cash account"}},"destination")).toBe("Cash account");
    expect(splitAccountName({...s,destinationType:null,destination:{...s.destination,name:null}},"destination")).toBeNull();
  });
});
