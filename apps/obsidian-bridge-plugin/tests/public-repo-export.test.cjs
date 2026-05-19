const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { exportPublicRepo } = require("../scripts/export-public-repo.cjs");

test("exportPublicRepo creates a standalone plugin repository layout", () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-local-bridge-"));

  try {
    exportPublicRepo({ outputDir });

    const requiredPaths = [
      "LICENSE",
      "README.md",
      "manifest.json",
      "package.json",
      "versions.json",
      "src/main.ts",
      "tests/package-contract.test.cjs",
      ".github/workflows/release.yml",
    ];

    for (const relativePath of requiredPaths) {
      assert.equal(fs.existsSync(path.join(outputDir, relativePath)), true, `missing ${relativePath}`);
    }
  } finally {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
});
