import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const inventory = readFileSync("docs/security/PROTECTED_ROUTES.md", "utf8");
const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const documented = new Map();
for (const [, verbs, route, policy] of inventory.matchAll(/^\|\s*([A-Z, ]+)\|\s*`([^'`]+)`\s*\|\s*([^|]+)\|/gm)) {
  for (const method of verbs.split(",").map(verb => verb.trim())) {
    const key = `${method} ${route}`;
    assert.ok(!documented.has(key), `Duplicate access policy for ${key}`);
    assert.ok(policy.trim(), `Missing access policy for ${key}`);
    documented.set(key, policy.trim());
  }
}

const actual = new Set();
function visitTree(directory, relative = directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const location = join(directory, entry.name);
    const sourcePath = `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      visitTree(location, sourcePath);
      continue;
    }
    if (!/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
    const contents = readFileSync(location, "utf8");
    const file = ts.createSourceFile(sourcePath, contents, ts.ScriptTarget.Latest, true);
    function findActions(node) {
      if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression) &&
          node.expression.text === "use server") actual.add(`ACTION ${sourcePath}`);
      ts.forEachChild(node, findActions);
    }
    findActions(file);
    if (!sourcePath.startsWith("app/")) continue;
    const segments = relative.slice(3).split("/").filter(segment => segment && !segment.startsWith("("));
    const route = "/" + segments.join("/");
    if (/^page\.[jt]sx?$/.test(entry.name)) actual.add(`PAGE ${route}`);
    if (/^manifest\.[jt]s$/.test(entry.name)) actual.add("METADATA /manifest.webmanifest");
    if (/^robots\.[jt]s$/.test(entry.name)) actual.add("METADATA /robots.txt");
    if (/^sitemap\.[jt]s$/.test(entry.name)) actual.add(`METADATA ${route.replace(/\/$/, "")}/sitemap.xml`);
    if (!/^route\.[jt]sx?$/.test(entry.name)) continue;
    for (const node of file.statements) {
      const add = identifier => {
        if (identifier && methods.has(identifier.text)) actual.add(`${identifier.text} ${route}`);
      };
      if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const element of node.exportClause.elements) add(element.name);
      }
      if (!node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isFunctionDeclaration(node)) add(node.name);
      if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) add(declaration.name);
          if (ts.isObjectBindingPattern(declaration.name)) {
            for (const element of declaration.name.elements) add(element.name);
          }
        }
      }
    }
  }
}

for (const root of ["app", "components", "lib"]) visitTree(root);
if (existsSync("public/connect-sw.js")) actual.add("STATIC /connect-sw.js");
const worker = readFileSync("connect-worker.ts", "utf8");
if (worker.includes('"/api/messages/socket"')) actual.add("WORKER /api/messages/socket");
if (/\bscheduled\s*\(/.test(worker)) actual.add("SCHEDULED connect-worker.ts");
if (existsSync("lib/messaging-durable-object.ts")) actual.add("DURABLE lib/messaging-durable-object.ts");

const missing = [...actual].filter(key => !documented.has(key));
const stale = [...documented.keys()].filter(key => !actual.has(key));
assert.equal(missing.length + stale.length, 0, [
  ...missing.map(key => `Unclassified entry point: ${key}`),
  ...stale.map(key => `Stale access policy: ${key}`),
].join("\n"));
const apiOperations = [...actual].filter(key => methods.has(key.split(" ")[0])).length;
console.log(`Access inventory verified for ${apiOperations} authored route methods and ${actual.size - apiOperations} page, metadata, static, and Worker entries.`);
