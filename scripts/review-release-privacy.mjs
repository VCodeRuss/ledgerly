// Local review aid; not a secret scanner. Reports file paths and rule IDs only.
// Can also be piped to node inside an isolated container. Never commit personal terms.
import { readdirSync, readFileSync, lstatSync } from "node:fs";
import { resolve, relative, join } from "node:path";
const root = resolve(process.argv[2] || ".");
const source = process.argv[3] !== "image";
const skip = new Set([".git", "node_modules", ".next", "out", "coverage", "playwright-report", "test-results", "release-screenshots"]);
const patterns = [
  ["windows-user-path", /(?<![a-z0-9])[a-z]:[\\/]+(?:users|documents and settings)[\\/]+[^\\/\s"'<>]+/i],
  ["unix-user-path", /(?:\/home\/|\/Users\/)[^/\s"'<>]+/],
  ["windows-project-path", /(?<![a-z0-9])[a-z]:[\\/]+ledgerly(?:[\\/]|\b)/i],
  ["private-key-header", /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
];
const terms = (globalThis.privacyTerms || []).filter(x => typeof x === "string" && x.trim().length >= 3).map(x => x.trim().toLowerCase());
let files = 0, findings = 0, oversized = 0, symlinks = 0, errors = 0;
function walk(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name);
    if (entry.isSymbolicLink()) { symlinks++; continue; }
    if (entry.isDirectory()) { if (!(source && skip.has(entry.name))) walk(file); continue; }
    if (!entry.isFile()) continue;
    const rel = relative(root, file).replaceAll("\\", "/");
    try {
      if (lstatSync(file).size > 64 * 1024 * 1024) { oversized++; console.log(`MANUAL large-file ${rel}`); continue; }
      const body = readFileSync(file).toString("utf8");
      files++;
      const text = rel + "\n" + body;
      const lower = text.toLowerCase();
      const hits = patterns.filter(([, regex]) => regex.test(text)).map(([id]) => id);
      if (terms.some(term => lower.includes(term))) hits.push("owner-supplied-term");
      if (hits.length) { findings++; console.log(`REVIEW ${hits.join(",")} ${rel}`); }
    } catch { errors++; console.log(`UNREADABLE ${rel}`); }
  }
}
walk(root);
console.log(`Privacy review: ${files} files scanned; ${findings} flagged; ${oversized} oversized; ${symlinks} symlinks skipped; ${errors} unreadable; ${terms.length} private search terms.`);
if (errors) process.exitCode = 1;
