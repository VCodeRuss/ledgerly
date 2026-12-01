import { requireCompletePages, isCompleteSinglePage, requireCompleteSinglePage } from "./pagination";
import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapPage, mapSingle, mapTransaction } from "./mappers";
import { fingerprint, mapRule, mapRuleGroup, ruleBody, validateRange, createRuleBody, groupBody, requireEmptyGroup, type GroupDraft, type Rule, type RuleGroup, type Range } from "./rules-model";
import type { components } from "./generated/schema";
function checked(data:unknown,error:unknown,response:Response){if(!response.ok||data===undefined)throw new AccountApiError(response.status,error);return data;}
export async function loadRules(signal?:AbortSignal){
  const client=createFireflyClient();
  const groups=await requireCompletePages(async (page, signal)=>{const r=await client.GET("/v1/rule-groups",{params:{query:{page,limit:50}},signal});return mapPage(checked(r.data,r.error,r.response),mapRuleGroup);}, {signal});
  const rules=await requireCompletePages(async (page, signal)=>{const r=await client.GET("/v1/rules",{params:{query:{page,limit:50}},signal});return mapPage(checked(r.data,r.error,r.response),mapRule);}, {signal});
  return {groups:groups.sort((a,b)=>a.order-b.order),rules:rules.sort((a,b)=>a.order-b.order)};
}
async function loadRule(id:string){const r=await createFireflyClient().GET("/v1/rules/{id}",{params:{path:{id}}});return mapSingle(checked(r.data,r.error,r.response),mapRule);}
async function ensureUnchanged(original:Rule){const latest=await loadRule(original.id);if(fingerprint(latest)!==fingerprint(original))throw new Error("This rule changed since you opened it. Close, refresh and try again.");}
export async function saveRule(original:Rule,draft:Rule){await ensureUnchanged(original);const body=ruleBody(original,draft) satisfies components["schemas"]["RuleUpdate"];const r=await createFireflyClient().PUT("/v1/rules/{id}",{params:{path:{id:original.id}},body});return mapSingle(checked(r.data,r.error,r.response),mapRule);}
export async function testRule(rule:Rule,range:Range){validateRange(range);await ensureUnchanged(rule);const r=await createFireflyClient().GET("/v1/rules/{id}/test",{params:{path:{id:rule.id},query:range}});return mapPage(checked(r.data,r.error,r.response),mapTransaction);}
export type RulePreview=Awaited<ReturnType<typeof testRule>>;
function resultKey(preview:RulePreview){return JSON.stringify({total:preview.pagination.total,groups:preview.items.map(t=>({id:t.id,splits:t.splits.map(s=>s.journalId).sort()})).sort((a,b)=>a.id.localeCompare(b.id))});}
export async function runRule(rule:Rule,range:Range,preview:RulePreview){
  if(!rule.active||!preview.items.length||!isCompleteSinglePage(preview))throw new Error("An active rule with a complete nonempty preview is required.");
  const group=await createFireflyClient().GET("/v1/rule-groups/{id}",{params:{path:{id:rule.groupId}}});
  if(!mapSingle(checked(group.data,group.error,group.response),mapRuleGroup).active)throw new Error("Enable the rule group before running it.");
  const latest=await testRule(rule,range);
  if(!isCompleteSinglePage(latest)||resultKey(latest)!==resultKey(preview))throw new Error("Matching transactions changed. Test again before running.");
  const r=await createFireflyClient().POST("/v1/rules/{id}/trigger",{params:{path:{id:rule.id},query:range}});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
}

export async function createRule(draft:Rule){
  const body=createRuleBody(draft);
  const r=await createFireflyClient().POST("/v1/rules",{body});
  return mapSingle(checked(r.data,r.error,r.response),mapRule);
}
export async function deleteRule(original:Rule){
  await ensureUnchanged(original);
  const r=await createFireflyClient().DELETE("/v1/rules/{id}",{params:{path:{id:original.id}}});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
}
async function ensureGroupUnchanged(original:RuleGroup){
  const r=await createFireflyClient().GET("/v1/rule-groups/{id}",{params:{path:{id:original.id}}});
  const latest=mapSingle(checked(r.data,r.error,r.response),mapRuleGroup);
  if(JSON.stringify(latest)!==JSON.stringify(original))throw new Error("This group changed since you opened it. Close and refresh.");
}
export async function createGroup(draft:GroupDraft){
  const r=await createFireflyClient().POST("/v1/rule-groups",{body:groupBody(draft)});
  return mapSingle(checked(r.data,r.error,r.response),mapRuleGroup);
}
export async function saveGroup(original:RuleGroup,draft:GroupDraft){
  await ensureGroupUnchanged(original);
  const body=groupBody(draft) satisfies components["schemas"]["RuleGroupUpdate"];
  const r=await createFireflyClient().PUT("/v1/rule-groups/{id}",{params:{path:{id:original.id}},body});
  return mapSingle(checked(r.data,r.error,r.response),mapRuleGroup);
}
export async function deleteGroup(original:RuleGroup){
  await ensureGroupUnchanged(original);
  // Firefly cascades group deletion to its rules. Fail closed when the server reports any member.
  const client=createFireflyClient();
  const r=await client.GET("/v1/rule-groups/{id}/rules",{params:{path:{id:original.id},query:{page:1,limit:50}}});
  const members=mapPage(checked(r.data,r.error,r.response),mapRule);
  if(requireCompleteSinglePage(members).length!==0)throw new Error("This group is not empty. Delete its rules individually first.");
  // Also check the complete global listing; this is not an atomic server-side constraint.
  const latest=await loadRules();
  requireEmptyGroup(latest.rules,original.id);
  const result=await client.DELETE("/v1/rule-groups/{id}",{params:{path:{id:original.id}}});
  if(!result.response.ok)throw new AccountApiError(result.response.status,result.error);
}
