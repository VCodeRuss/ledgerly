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
// Reconcile notices for exact-version packages actually traced into standalone.
// Do not infer license text from a license identifier, or assign a parent's notice
// to a different package. Keep unmatched packages visible for release review.
const standalone = join(root, ".next", "standalone");
if (!existsSync(standalone)) throw new Error("Standalone output missing");
function manifests(dir, result) {
  for (const e of readdirSync(dir, {withFileTypes:true})) {
    const p=join(dir,e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) manifests(p,result);
    else if(e.isFile() && e.name==="package.json") {
      const j=JSON.parse(readFileSync(p,"utf8"));
      if(typeof j.name==="string" && typeof j.version==="string") result.push({dir:dirname(p),name:j.name,version:j.version,license:j.license??null});
    }
  }
}
const runtime=[], installed=[];
manifests(standalone,runtime);
const unmatched=runtime.filter(p=>relative(standalone,p.dir).split(sep).includes("node_modules") && !inventory.some(x=>x.name===p.name&&x.version===p.version&&x.notices.length));
if(unmatched.length) manifests(join(root,"node_modules"),installed);
const seen = new Set();
for(const p of unmatched) {
  const key=JSON.stringify([p.name,p.version]); if(seen.has(key)) continue; seen.add(key);
  const exact=[...runtime,...installed].filter(q=>q.name===p.name&&q.version===p.version);
  const location=`node_modules/.ledgerly-runtime-notices/${String(seen.size).padStart(4,"0")}`;
  const row={location,name:p.name,version:p.version,declaredLicense:p.license,notices:[],runtimeNoticeSources:[]};
  for(const [i,q] of exact.entries()) {
    const prefix=`source-${i}`;
    function copyNotices(dir) {
      for(const e of readdirSync(dir,{withFileTypes:true})) {
        const f=join(dir,e.name); if(e.isSymbolicLink()) continue;
        if(e.isDirectory()) { if(e.name!=="node_modules" && !existsSync(join(f,"package.json"))) copyNotices(f); continue; }
        if(!e.isFile()||/\.(?:[cm]?js|jsx|tsx?|map|wasm|node|png|jpe?g|gif|zip|gz|woff2?|ttf|otf)$/i.test(e.name)) continue;
        const rel=relative(q.dir,f);
        if(!notices.test(e.name)&&!rel.split(sep).slice(0,-1).some(x=>/^(?:licenses?|notices?)$/i.test(x))) continue;
        if(!readFileSync(f).length) continue;
        const n=join(prefix,rel), dest=join(output,location,n);
        mkdirSync(dirname(dest),{recursive:true}); copyFileSync(f,dest); count++;
        row.notices.push(n.split(sep).join("/"));
        row.runtimeNoticeSources.push({notice:n.split(sep).join("/"),source:relative(root,f).split(sep).join("/")});
      }
    }
    copyNotices(q.dir);
  }
  row.notices.sort(); inventory.push(row);
}
writeFileSync(join(output, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
console.log(`License inventory: ${inventory.length} installed packages; ${count} notice files; ${inventory.filter(p => !p.notices.length).length} packages without matching notice files (review required).`);
