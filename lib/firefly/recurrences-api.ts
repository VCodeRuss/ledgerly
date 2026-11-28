import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapPage, mapSingle } from "./mappers";
import { mapRecurrence, type Recurrence } from "./mappers/recurrences";
import { createRecurrenceBody, updateRecurrenceBody, type RecurrenceForm } from "./recurrences-model";
import type { components } from "./generated/schema";
function checked(data:unknown,error:unknown,response:Response){if(!response.ok||data===undefined)throw new AccountApiError(response.status,error);return data;}
export async function loadRecurrences(page:number,signal?:AbortSignal){
  const r=await createFireflyClient().GET("/v1/recurrences",{params:{query:{page,limit:50}},signal});
  return mapPage(checked(r.data,r.error,r.response),mapRecurrence);
}
export async function loadRecurrence(id:string,signal?:AbortSignal){
  const r=await createFireflyClient().GET("/v1/recurrences/{id}",{params:{path:{id}},signal});
  return mapSingle(checked(r.data,r.error,r.response),mapRecurrence);
}
export async function saveRecurrence(form:RecurrenceForm,today:string,existing?:Recurrence){
  const client=createFireflyClient();
  if(existing){
    const current=await loadRecurrence(existing.id);
    const ids=(r:Recurrence)=>JSON.stringify(r.transactions.map(t=>t.id).sort());
    if(ids(current)!==ids(existing)||current.repetitions.length!==existing.repetitions.length)throw new Error("This schedule changed while editing. Close and reopen the editor before saving.");
  }
  const r=existing?await client.PUT("/v1/recurrences/{id}",{params:{path:{id:existing.id}},body:updateRecurrenceBody(form,today,existing) satisfies components["schemas"]["RecurrenceUpdate"]}):await client.POST("/v1/recurrences",{body:createRecurrenceBody(form,today) satisfies components["schemas"]["RecurrenceStore"]});
  return mapSingle(checked(r.data,r.error,r.response),mapRecurrence);
}
