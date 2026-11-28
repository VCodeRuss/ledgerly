import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--dev-network")) {
  console.error("Usage: node scripts/init-prod-env.mjs [--dev-network]");
  process.exit(1);
}
const shared = args[0] === "--dev-network";
const settings = [
  "# Private Ledgerly production configuration. Never commit or share.",
  `LEDGERLY_SESSION_SECRET=${randomBytes(32).toString("hex")}`,
  "LEDGERLY_ORIGIN=http://127.0.0.1:3001",
  "LEDGERLY_PORT=3001",
  `FIREFLY_URL=${shared ? "http://firefly:8080" : "http://host.docker.internal:8080"}`,
  "FIREFLY_PUBLIC_URL=http://localhost:8080",
  "DATA_IMPORTER_URL=",
  ...(shared ? ["LEDGERLY_FIREFLY_NETWORK=ledgerly-dev_default"] : ["# LEDGERLY_FIREFLY_NETWORK=existing_network"]),
];
try {
  await writeFile(new URL("../.env.prod", import.meta.url), `${settings.join("\n")}\n`, { flag: "wx", mode: 0o600 });
  console.log("Created .env.prod with a private session secret.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env.prod already exists; preserving existing configuration.");
}
