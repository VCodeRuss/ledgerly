// Packaging only: retain build dependencies; remove unused runtime image optimizer before COPY.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const need = (x, m) => { if (!x) throw new Error(m); };
const nativePackage = (name, parent) => name === "sharp" && parent === "node_modules" || parent === "@img" && /^sharp-/.test(name);
const nativeFile = name => /(?:libvips|sharp[^/]*\.node)/i.test(name);
// Exact, verified duplicate notice artifacts traced by Next.js. The canonical
// builder /app/licenses tree is copied separately to /usr/share/doc/ledgerly.
const duplicateNotices = new Map(Object.entries({
  "licenses/runtime-v1.4.0/sharp-libvips-linux-x64-1.3.4-README.md": "b4fb1a9f5909cfd58edb4177c2028ce3033cf8651aef740a554c1dc58b3c5ee3",
  "licenses/runtime-v1.4.0/sharp-libvips-linux-x64-1.3.4-versions.json": "e2611d5d854815a8b33c8a3d2ec649511a9596ccf16844e8eae7cf81e79881c4",
  "licenses/runtime-v1.4.0/sharp-libvips-v1.3.4-recipe.tar.gz": "a8e96acb479c9bc1a5b7950f8f25aa6c8e1ef3a19755b45cf2f00d506aeaccc0"
}));
function walk(dir, visit) {
  for (const e of fs.readdirSync(dir, {withFileTypes:true})) {
    const f = path.join(dir, e.name);
    if (visit(f, e)) continue;
    if (e.isDirectory()) walk(f, visit);
  }
}
export function prune(root) {
  need(fs.statSync(root).isDirectory(), "Standalone output missing");
  const removed = [];
  walk(root, (f,e) => {
    if (nativePackage(e.name,path.basename(path.dirname(f)))) {
      removed.push(path.relative(root,f)); fs.rmSync(f,{recursive:true,force:true}); return true;
    }
    return false;
  });
  // Preserve the strict native-file detector; remove only byte-identical traced
  // duplicates, never their canonical source or runtime notice copies.
  walk(root, (f,e) => {
    const rel = path.relative(root,f).split(path.sep).join("/");
    const expected = duplicateNotices.get(rel);
    if (!expected) return false;
    need(e.isFile() && !e.isSymbolicLink(), "Unexpected duplicate notice type: "+rel);
    need(createHash("sha256").update(fs.readFileSync(f)).digest("hex")===expected,
      "Duplicate notice hash mismatch: "+rel);
    fs.unlinkSync(f); removed.push(rel); return true;
  });
  const bad = inspect(root);
  need(!bad.length,"Native optimizer remains in standalone: "+bad.join(", "));
  return removed;
}
export function inspect(root) {
  const bad=[];
  walk(root,(f,e)=>{
    if (nativePackage(e.name,path.basename(path.dirname(f))) || nativeFile(e.name)) bad.push(path.relative(root,f));
    if (e.isFile() && e.name === "package.json") {
      const j=JSON.parse(fs.readFileSync(f,"utf8"));
      if(j.name === "sharp" || /^@img\/sharp-/.test(j.name||"")) bad.push(path.relative(root,f));
    }
    return false;
  });
  return bad;
}
export function sourceIndex(raw, versions, arch) {
  const packages=raw.trim().split(/\r?\n/).map(line=>{
    const [binary,version,source,sourceVersion,...extra]=line.split("\t");
    need(binary&&version&&source&&sourceVersion&&!extra.length,"Invalid dpkg source record");
    return {binary,version,source,sourceVersion,sourcePage:`https://snapshot.debian.org/package/${encodeURIComponent(source)}/${encodeURIComponent(sourceVersion)}/`,metadata:`https://snapshot.debian.org/mr/package/${encodeURIComponent(source)}/${encodeURIComponent(sourceVersion)}/srcfiles`};
  });
  need(packages.length>0,"Empty Debian source index");
  return {ledgerlySource:"https://github.com/VCodeRuss/ledgerly/tree/v1.4.0",architecture:arch,node:versions.node,nodeSource:`https://nodejs.org/dist/v${versions.node}/node-v${versions.node}.tar.gz`,nodeOpenSSL:versions.openssl,nodeSQLite:versions.sqlite||null,packages,scope:"Exact installed source package identities and source access directions; not legal clearance."};
}
if(process.argv[2]==="prune") {
  console.log(JSON.stringify({removed:prune("/app/.next/standalone")}));
} else if(process.argv[2]==="index") {
  need(!inspect("/app").length,"Native optimizer remains in runtime");
  const raw=execFileSync("dpkg-query",["-W","-f=${binary:Package}\t${Version}\t${source:Package}\t${source:Version}\n"],{encoding:"utf8"});
  const index=sourceIndex(raw,process.versions,process.arch);
  fs.writeFileSync("/usr/share/doc/ledgerly/SOURCE-PACKAGES.json",JSON.stringify(index,null,2)+"\n",{flag:"wx"});
} else if(process.argv[2]==="verify") {
  const bad=inspect("/app");
  const extra=[];
  for(const root of ["/usr/lib","/usr/local/lib","/lib"]) if(fs.existsSync(root))walk(root,(f,e)=>{if(nativeFile(e.name))extra.push(f);return false;});
  const config=fs.readFileSync("/app/server.js","utf8");
  need(/"unoptimized"\s*:\s*true/.test(config),"Standalone image config not disabled");
  need(!bad.length&&!extra.length,"Native optimizer found in image");
  console.log(JSON.stringify({nativeOptimizerFiles:bad,systemNativeOptimizerFiles:extra,unoptimized:true,sourceIndex:JSON.parse(fs.readFileSync("/usr/share/doc/ledgerly/SOURCE-PACKAGES.json","utf8"))}));
}
