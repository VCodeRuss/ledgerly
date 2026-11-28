import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";

const secrets = [
  `DEV_APP_KEY=base64:${randomBytes(32).toString("base64")}`,
  `DEV_DB_PASSWORD=${randomBytes(24).toString("hex")}`,
  `DEV_DB_ROOT_PASSWORD=${randomBytes(24).toString("hex")}`,
];
try {
  await writeFile(new URL("../.env.dev", import.meta.url), `${secrets.join("\n")}\n`, { flag: "wx", mode: 0o600 });
  console.log("Created .env.dev with random local development secrets.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env.dev already exists; preserving existing secrets.");
}
