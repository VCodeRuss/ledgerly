// Collect text notices from the actual locked npm install, including bundled
// notices in packages such as Next.js. This is an inventory, not legal clearance.
import { readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, relative, join, dirname, sep } from "node:path";

const root = resolve(process.argv[2] || ".");
const output = resolve(process.argv[3] || ".release-notices");
if (output === root || existsSync(output)) throw new Error("Notice output must be a new directory");
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
const notices = /(?:^|[._-])(?:licen[cs]es?|copying|copyright|notices?|ofl|unlicense|third[-_ ]?party[-_ ]?(?:licen[cs]es?|notices?))(?:$|[._-])/i;
const inventory = [];
let count = 0;
function collect(folder, packageRoot, found) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") collect(full, packageRoot, found);
    } else if (entry.isFile() && !/\.(?:[cm]?js|jsx|tsx?|map|wasm|node|png|jpe?g|gif|zip|gz|woff2?|ttf|otf)$/i.test(entry.name) && (notices.test(entry.name) || relative(packageRoot, full).split(sep).slice(0,-1).some(p => /^(?:licenses?|notices?)$/i.test(p)))) {
      const rel = relative(root, full);
      const dest = join(output, rel);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(full, dest);
      found.push(relative(packageRoot, full).split(sep).join("/"));
      count++;
    }
  }
}
mkdirSync(output, { recursive: true });
for (const [location, meta] of Object.entries(lock.packages || {})) {
  if (!location.startsWith("node_modules/")) continue;
  const dir = resolve(root, location);
  if (!dir.startsWith(root + sep + "node_modules" + sep)) throw new Error("Invalid lockfile path");
  const manifest = join(dir, "package.json");
  if (!existsSync(manifest)) continue; // optional packages absent on this platform
  const installed = JSON.parse(readFileSync(manifest, "utf8"));
  const found = [];
  collect(dir, dir, found);
  inventory.push({ location, name: installed.name, version: installed.version, declaredLicense: installed.license ?? meta.license ?? null, notices: found.sort() });
}
writeFileSync(join(output, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
console.log(`License inventory: ${inventory.length} installed packages; ${count} notice files; ${inventory.filter(p => !p.notices.length).length} packages without matching notice files (review required).`);
