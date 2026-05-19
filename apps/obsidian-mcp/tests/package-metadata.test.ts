import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const packageJsonPath = path.resolve(process.cwd(), "package.json");
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as Record<string, unknown>;
const versionSourcePath = path.resolve(process.cwd(), "src", "version.ts");
const versionSource = fs.readFileSync(versionSourcePath, "utf8");

test("package metadata is ready for public npm publication", () => {
  assert.equal(packageJson.private, undefined);
  assert.equal(packageJson.name, "@dan_cmos/obsidian-vault-mcp");
  assert.equal(packageJson.license, "MIT");
  assert.deepEqual(packageJson.repository, {
    type: "git",
    url: "git+https://github.com/DanielMendesSensei/Obsidian-MCP.git",
    directory: "apps/obsidian-mcp",
  });
  assert.equal(
    packageJson.homepage,
    "https://github.com/DanielMendesSensei/Obsidian-MCP/tree/main/apps/obsidian-mcp#readme",
  );
  assert.deepEqual(packageJson.bugs, {
    url: "https://github.com/DanielMendesSensei/Obsidian-MCP/issues",
  });
  assert.equal(packageJson.mcpName, "io.github.danielmendessensei/obsidian-vault");
});

test("published tarball metadata includes required files", () => {
  const files = Array.isArray(packageJson.files) ? packageJson.files : [];
  assert.deepEqual(files, ["dist", "README.md", "LICENSE", "CHANGELOG.md"]);
});

test("runtime server version stays in sync with package.json", () => {
  assert.match(versionSource, new RegExp(`packageVersion = "${String(packageJson.version).replace(/\./g, "\\.")}"`));
});

test("CHANGELOG includes the current package version", () => {
  const changelogPath = path.resolve(process.cwd(), "CHANGELOG.md");
  const changelog = fs.readFileSync(changelogPath, "utf8");
  assert.match(changelog, new RegExp(`## \\[${String(packageJson.version).replace(/\./g, "\\.")}\\]`));
});
