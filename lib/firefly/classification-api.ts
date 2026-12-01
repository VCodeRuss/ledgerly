import { requireCompletePages } from "./pagination";
import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapCategory, mapTag, mapPage, mapSingle, type Category, type Tag } from "./mappers";
import type { components } from "./generated/schema";
import type { Kind } from "./classification-model";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
export async function loadClassification(signal?: AbortSignal): Promise<{ categories: Category[]; tags: Tag[] }> {
  const client = createFireflyClient();
  const [c, t] = await Promise.all([
    requireCompletePages(async (page, signal) => {
      const r = await client.GET("/v1/categories", { params: { query: { page, limit: 50 } }, signal });
      return mapPage(checked(r.data, r.error, r.response), mapCategory);
    }, { signal }),
    requireCompletePages(async (page, signal) => {
      const r = await client.GET("/v1/tags", { params: { query: { page, limit: 50 } }, signal });
      return mapPage(checked(r.data, r.error, r.response), mapTag);
    }, { signal }),
  ]);
  return { categories: c, tags: t };
}
export async function saveCategory(body: components["schemas"]["CategoryStore"], id?: string) {
  const c = createFireflyClient();
  const r = id ? await c.PUT("/v1/categories/{id}", { params: { path: { id } }, body }) : await c.POST("/v1/categories", { body });
  return mapSingle(checked(r.data, r.error, r.response), mapCategory);
}
export async function saveTag(body: components["schemas"]["TagModelStore"], id?: string) {
  const c = createFireflyClient();
  const r = id ? await c.PUT("/v1/tags/{tag}", { params: { path: { tag: id } }, body }) : await c.POST("/v1/tags", { body });
  return mapSingle(checked(r.data, r.error, r.response), mapTag);
}
export async function deleteClassification(kind: Kind, id: string) {
  const c = createFireflyClient();
  const r = kind === "category" ? await c.DELETE("/v1/categories/{id}", { params: { path: { id } } }) : await c.DELETE("/v1/tags/{tag}", { params: { path: { tag: id } } });
  if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
}
