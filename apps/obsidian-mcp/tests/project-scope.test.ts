import assert from "node:assert/strict";
import test from "node:test";

import {
  isPathLikeIdentifier,
  normalizeProjectRoot,
  scopeFolder,
  scopeIdentifier,
  scopeNotePath,
} from "../src/project-scope.js";

test("normalizeProjectRoot trims slashes and preserves nested folders", () => {
  assert.equal(normalizeProjectRoot("/Central Vault/Project Alpha//"), "Central Vault/Project Alpha");
});

test("normalizeProjectRoot rejects traversal outside the vault root", () => {
  assert.throws(() => normalizeProjectRoot("../outside"), /vault root/);
});

test("scopeFolder defaults list and search operations to the project root", () => {
  assert.equal(scopeFolder(undefined, "Central Vault/Project Alpha"), "Central Vault/Project Alpha");
  assert.equal(scopeFolder("docs", "Central Vault/Project Alpha"), "Central Vault/Project Alpha/docs");
  assert.equal(
    scopeFolder("Central Vault/Project Alpha/docs", "Central Vault/Project Alpha"),
    "Central Vault/Project Alpha/docs",
  );
});

test("scopeNotePath prefixes writes with the project root", () => {
  assert.equal(scopeNotePath("docs/Roadmap", "Central Vault/Project Alpha"), "Central Vault/Project Alpha/docs/Roadmap");
});

test("scopeIdentifier prefixes path-like identifiers and preserves headings", () => {
  assert.equal(scopeIdentifier("[[docs/Roadmap#Next Steps]]", "Central Vault/Project Alpha"), "Central Vault/Project Alpha/docs/Roadmap#Next Steps");
});

test("isPathLikeIdentifier distinguishes basenames from explicit paths", () => {
  assert.equal(isPathLikeIdentifier("Roadmap"), false);
  assert.equal(isPathLikeIdentifier("docs/Roadmap"), true);
  assert.equal(isPathLikeIdentifier("Roadmap.md"), true);
});
