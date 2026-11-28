import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// Regression guard, not a full dataflow proof. Number arithmetic for dates,
// pagination, layout and currency precision metadata is permitted.
const moneyName = /(?:amount|balance|spent|earned|spending|income|expense|networth|net_worth|sum|price|cost|totalmoney|decimalstring|lefttosave|savepermonth)/i;
function monetary(node: ts.Node): boolean {
  if (ts.isPropertyAccessExpression(node)) return moneyName.test(node.name.text);
  if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)) return moneyName.test(node.argumentExpression.text);
  if (ts.isIdentifier(node)) return moneyName.test(node.text);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) return monetary(node.expression);
  if (ts.isBinaryExpression(node)) return monetary(node.left) || monetary(node.right);
  return false;
}
const operators = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken, ts.SyntaxKind.PercentToken, ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.MinusEqualsToken, ts.SyntaxKind.AsteriskEqualsToken, ts.SyntaxKind.SlashEqualsToken, ts.SyntaxKind.PercentEqualsToken, ts.SyntaxKind.AsteriskAsteriskEqualsToken]);
function violations(source: string, filename: string): string[] {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const result: string[] = [];
  function flag(node: ts.Node) { result.push(`${filename}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}: ${node.getText(file)}`); }
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(file);
      if (/(?:^|\.)(?:parseFloat|toNumber)$/.test(callee)) flag(node);
      if (/(?:^|\.)(?:Number|parseInt)$/.test(callee) && node.arguments.some(monetary)) flag(node);
      if (/^Math\./.test(callee) && node.arguments.some(monetary)) flag(node);
    }
    if (ts.isBinaryExpression(node) && operators.has(node.operatorToken.kind) && (monetary(node.left) || monetary(node.right))) flag(node);
    if (ts.isPrefixUnaryExpression(node) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator) && monetary(node.operand)) flag(node);
    if (ts.isPostfixUnaryExpression(node) && monetary(node.operand)) flag(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return result;
}
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ["generated", "node_modules", ".next", ".git", "coverage", "tests"].includes(entry.name) ? [] : files(path);
    return /\.(?:tsx?|[cm]?js|[cm]ts)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}
it("blocks common floating-point money operations in application source", () => {
  const root = process.cwd();
  const sources = ["app", "components", "lib", "mocks", "scripts"].flatMap(dir => files(join(root, dir)));
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.flatMap(file => violations(readFileSync(file, "utf8"), relative(root, file)))).toEqual([]);
});
it("detects unsafe examples but allows non-money pagination math", () => {
  expect(violations("parseFloat(amount); Number(row.balance); a.toNumber(); amount * 100; +price; Math.round(totalMoney);", "example.ts")).toHaveLength(6);
  expect(violations("Number(query.get('page')); (page - 1) * limit; addDecimal(amount, other);", "example.ts")).toEqual([]);
});
