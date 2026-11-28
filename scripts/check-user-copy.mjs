import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
export const forbidden = /\bT\d+(?:[AB])?\.\d+\b|\bPhase\s+\d+[AB]?\b|\bTODO\b|\blorem(?: ipsum)?\b|\(server\)|Ledgerly demo:|\b(?:scaffold|mock|fixture|payload|mapper|proxy|endpoint|query|cache)\b/i;
const fixtureName = /^(?:Ledgerly\s+)?(?:test|demo|sample)\b|\btest(?:ing)?\b|Ledgerly demo:/i;
const ignoredAttributes = new Set(["className","id","key","name","value","href","type","method","action","role","htmlFor","variant","size","tone","inputMode","autoComplete","data-theme"]);
const failures = [];
function walk(dir) { return readdirSync(dir, {withFileTypes:true}).flatMap(e => e.isDirectory() ? walk(join(dir,e.name)) : [join(dir,e.name)]); }
function check(file, source) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const rel = relative(root,file).replaceAll("\\","/");
  const fixture = rel.startsWith("mocks/");
  function report(n, value) { failures.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1}: ${value}`); }
  function visit(n) {
    if (!fixture && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText(sf) === "console") report(n,"Console call in user-facing code; review production diagnostics.");
    if (ts.isJsxExpression(n) && n.expression && /^(?:error|err|e|\w+\.error|optionsError)\.message$/.test(n.expression.getText(sf))) report(n,"Raw error rendered directly; use the central error map.");
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isJsxAttribute(n) && ignoredAttributes.has(n.name.getText(sf))) return;
    if (ts.isPropertyAssignment(n) && ["task","queryKey","id","type","key","value","path","code","className"].includes(n.name.getText(sf))) return;
    if (ts.isJsxText(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) {
      const value = ts.isTemplateExpression(n) ? n.getText(sf).slice(1,-1) : n.text;
      // Route names, CSS class lists and machine-only identifiers are not copy.
      if (value.trim() && (/(?:\bT\d+(?:[AB])?\.\d+\b|\bTODO\b|\blorem\b)/i.test(value) || (!/^[\w./@:-]+$/.test(value.trim()) && forbidden.test(value)) || ((ts.isJsxText(n) || ts.isJsxAttribute(n.parent) || (ts.isPropertyAssignment(n.parent) && /^(title|description|label|placeholder|alt|message)$/.test(n.parent.name.getText(sf)))) && forbidden.test(value)))) report(n,value.trim());
      if (fixture && ts.isPropertyAssignment(n.parent) && /^(?:name|title|description)$/.test(n.parent.name.getText(sf)) && fixtureName.test(value)) report(n,value);
    }
    ts.forEachChild(n,visit);
  }
  visit(sf);
}
for (const folder of ["app","components","lib/shell","mocks"]) for (const file of walk(join(root,folder))) {
  const rel=relative(root,file).replaceAll("\\","/");
  if (!/\.(tsx?|json)$/.test(file) || rel.startsWith("app/design/") || rel.startsWith("app/api/")) continue;
  if (file.endsWith(".json")) {
    const visit=(obj)=>{if(obj&&typeof obj==="object")for(const [key,value] of Object.entries(obj)){if(["name","title","description"].includes(key)&&typeof value==="string"&&fixtureName.test(value))failures.push(`${rel}: ${value}`);else visit(value);}};
    visit(JSON.parse(readFileSync(file,"utf8"))); continue;
  }
  check(file,readFileSync(file,"utf8"));
}
if (failures.length) { console.error(failures.join("\n")); process.exitCode=1; }
else console.log("User-facing copy check passed.");
