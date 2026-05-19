import assert from "node:assert/strict";
import test from "node:test";

import { getConfig } from "../src/config.js";

test("getConfig reads the local bridge environment", () => {
  const config = getConfig({
    OBSIDIAN_BRIDGE_BASE_URL: "http://127.0.0.1:27124/",
    OBSIDIAN_BRIDGE_TOKEN: "secret",
    OBSIDIAN_BRIDGE_TIMEOUT_MS: "15000",
    OBSIDIAN_BRIDGE_PROJECT_ROOT: "/Central Vault/Project Alpha//",
  });

  assert.equal(config.baseUrl, "http://127.0.0.1:27124");
  assert.equal(config.token, "secret");
  assert.equal(config.timeoutMs, 15000);
  assert.equal(config.projectRoot, "Central Vault/Project Alpha");
});

test("getConfig rejects missing required variables", () => {
  assert.throws(() => getConfig({}), /Missing OBSIDIAN_BRIDGE_BASE_URL/);
});

test("getConfig accepts OBSIDIAN_PROJECT_ROOT as a compatibility alias", () => {
  const config = getConfig({
    OBSIDIAN_BRIDGE_BASE_URL: "http://127.0.0.1:27124",
    OBSIDIAN_BRIDGE_TOKEN: "secret",
    OBSIDIAN_PROJECT_ROOT: "Central Vault/Project Beta",
  });

  assert.equal(config.projectRoot, "Central Vault/Project Beta");
});

test("getConfig rejects an invalid project root", () => {
  assert.throws(
    () =>
      getConfig({
        OBSIDIAN_BRIDGE_BASE_URL: "http://127.0.0.1:27124",
        OBSIDIAN_BRIDGE_TOKEN: "secret",
        OBSIDIAN_BRIDGE_PROJECT_ROOT: "../outside",
      }),
    /PROJECT_ROOT must stay inside the vault root/,
  );
});
