import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const packageJsonPath = path.resolve(process.cwd(), "package.json");
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as Record<string, unknown>;

test("package metadata is ready for public npm publication", () => {
  assert.equal(packageJson.private, undefined);
  assert.equal(packageJson.license, "MIT");
  assert.equal(typeof packageJson.repository, "object");
  assert.equal(typeof packageJson.homepage, "string");
  assert.equal(typeof packageJson.bugs, "object");
  assert.equal(typeof packageJson.mcpName, "string");
  assert.match(String(packageJson.mcpName), /^io\.github\.[^/]+\/[^/]+$/);
});

test("published tarball metadata includes required files", () => {
  const files = Array.isArray(packageJson.files) ? packageJson.files : [];
  assert.deepEqual(files, ["dist", "README.md", "LICENSE"]);
});
