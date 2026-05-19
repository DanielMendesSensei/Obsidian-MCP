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

test("createSecureToken falls back to node crypto when Web Crypto is unavailable", () => {
  let requireCalls = 0;

  const token = createSecureToken(
    4,
    (id) => {
      requireCalls += 1;
      assert.equal(id, "crypto");
      return {
        randomBytes(size) {
          assert.equal(size, 4);
          return Uint8Array.from([1, 2, 3, 4]);
        },
      };
    },
    null,
  );

  assert.equal(requireCalls, 1);
  assert.equal(token, Buffer.from([1, 2, 3, 4]).toString("base64url"));
});

test("createSecureToken fails when no secure random source is available", () => {
  assert.throws(
    () =>
      createSecureToken(
        4,
        () => {
          throw new Error("missing");
        },
        null,
      ),
    /No secure random source is available/,
  );
});
