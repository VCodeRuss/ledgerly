import { randomBytes } from "node:crypto";
import { readFile, appendFile } from "node:fs/promises";
const file = new URL("../.env.local", import.meta.url);
let current = "";
try { current = await readFile(file, "utf8"); } catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (/^\s*LEDGERLY_SESSION_SECRET\s*=/m.test(current)) {
  console.log("Existing session secret preserved.");
} else {
  await appendFile(file, `\nLEDGERLY_SESSION_SECRET=${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
  console.log("Created session secret in .env.local. Keep this file private.");
}
