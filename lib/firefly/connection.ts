import createClient from "openapi-fetch";
import type { paths } from "./generated/schema";
import { ConnectionError, TESTED_VERSION, validToken } from "./config";
import type { Credentials } from "./session-crypto";

export type ConnectionInfo = { version: string; userId: string; warning: boolean };
export async function validateConnection({ base, token }: Credentials): Promise<ConnectionInfo> {
  if (!validToken(token)) throw new ConnectionError("invalid_token");
  const client = createClient<paths>({
    baseUrl: `${base}/api`,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    fetch: async (request) => {
      let response: Response;
      try { response = await fetch(request, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8000) }); }
      catch { throw new ConnectionError("unreachable"); }
      if ([401, 403].includes(response.status)) throw new ConnectionError("invalid_token");
      if (response.status === 404 || (response.status >= 300 && response.status < 400)) throw new ConnectionError("wrong_server");
      if (!response.ok) throw new ConnectionError("server_error");
      if (!response.headers.get("content-type")?.includes("json")) throw new ConnectionError("wrong_server");
      return response;
    },
  });
  try {
    const about = await client.GET("/v1/about");
    const version = about.data?.data?.version;
    if (typeof version !== "string" || !/^v?\d+\.\d+\.\d+/.test(version)) throw new ConnectionError("wrong_server");
    if (!/^v?6\./.test(version)) throw new ConnectionError("unsupported_version");
    const user = await client.GET("/v1/about/user");
    const id = user.data?.data?.id;
    if (typeof id !== "string" && typeof id !== "number") throw new ConnectionError("wrong_server");
    return { version, userId: String(id), warning: version.replace(/^v/, "") !== TESTED_VERSION };
  } catch (error) {
    if (error instanceof ConnectionError) throw error;
    throw new ConnectionError("wrong_server");
  }
}
