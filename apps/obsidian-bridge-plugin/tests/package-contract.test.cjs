const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appDir = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(appDir, relativePath), "utf8");
}

test("package script is self-contained and does not depend on obsidian-mcp node_modules", () => {
  const scriptSource = read("scripts/package-plugin.cjs");

  assert.doesNotMatch(scriptSource, /obsidian-mcp[\\/]+node_modules/);
  assert.doesNotMatch(scriptSource, /Packaged Multify Obsidian Bridge/);
  assert.doesNotMatch(scriptSource, /keep apps\/obsidian-mcp\/node_modules available/);
});

test("package.json declares the local build dependency needed for packaging", () => {
  const packageJson = JSON.parse(read("package.json"));

  assert.equal(typeof packageJson.devDependencies?.esbuild, "string");
  assert.equal(packageJson.license, "MIT");
  assert.equal(packageJson.private, true);
});

test("manifest uses a public submission-safe id and generic metadata", () => {
  const manifest = JSON.parse(read("manifest.json"));

  assert.equal(manifest.id, "vault-local-bridge");
  assert.doesNotMatch(manifest.id, /obsidian/i);
  assert.doesNotMatch(manifest.name, /Multify/);
  assert.doesNotMatch(manifest.name, /Obsidian/);
  assert.doesNotMatch(manifest.description, /Multify|Obsidian/);
  assert.doesNotMatch(manifest.author, /Multify/);
});

test("README is written for public distribution instead of an internal workflow", () => {
  const readme = read("README.md");

  assert.doesNotMatch(readme, /# Multify Obsidian Bridge Plugin/);
  assert.doesNotMatch(readme, /`multify-obsidian-mcp`/);
  assert.match(readme, /authenticated localhost bridge/i);
  assert.match(readme, /standalone plugin repository/i);
});
