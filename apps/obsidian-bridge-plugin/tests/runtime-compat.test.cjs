const test = require("node:test");
const assert = require("node:assert/strict");

const { createSecureToken, loadNodeModule } = require("../dist/lib/runtime-compat.js");

test("loadNodeModule returns the first available module", () => {
  const seen = [];
  const moduleValue = loadNodeModule(["missing-a", "present"], (id) => {
    seen.push(id);
    if (id === "present") {
      return { ok: true };
    }
    throw new Error("not found");
  });

  assert.deepEqual(seen, ["missing-a", "present"]);
  assert.deepEqual(moduleValue, { ok: true });
});

test("createSecureToken uses Web Crypto when available", () => {
  const fakeCrypto = {
    getRandomValues(target) {
      for (let index = 0; index < target.length; index += 1) {
        target[index] = index + 1;
      }
      return target;
    },
  };

  const token = createSecureToken(8, () => {
    throw new Error("node crypto should not be used");
  }, fakeCrypto);

  assert.equal(typeof token, "string");
  assert.ok(token.length >= 8);
});
