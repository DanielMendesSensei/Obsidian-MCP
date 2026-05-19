#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const pluginRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(pluginRoot, "..", "..");
const defaultOutputDir = path.join(repoRoot, "artifacts", "vault-local-bridge-plugin");

const filesToCopy = [
  "README.md",
  "manifest.json",
  "package.json",
  "tsconfig.json",
  "versions.json",
];

const directoriesToCopy = [
  "scripts",
  "src",
  "tests",
];

const standaloneReleaseWorkflow = `name: Release Vault Local Bridge

on:
  push:
    tags:
      - "*"

permissions:
  contents: write

jobs:
  release:
    runs-on: ubuntu-latest

    steps:
      - name: Check out repository
        uses: actions/checkout@v4

      - name: Use Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Install dependencies
        run: npm install --package-lock=false

      - name: Verify tag matches manifest version
        run: |
          TAG_VERSION="\${GITHUB_REF_NAME}"
          MANIFEST_VERSION="$(node -p "require('./manifest.json').version")"
          test "$TAG_VERSION" = "$MANIFEST_VERSION"

      - name: Run tests
        run: npm test

      - name: Run type checks
        run: npm run check

      - name: Build plugin release
        run: npm run build

      - name: Create GitHub release
        uses: softprops/action-gh-release@v2
        with:
          generate_release_notes: true
          files: |
            release/main.js
            release/manifest.json
            release/versions.json
`;

function ensureDir(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
}

function copyFile(sourcePath, targetPath) {
  ensureDir(path.dirname(targetPath));
  fs.copyFileSync(sourcePath, targetPath);
}

function copyDirectory(sourceDir, targetDir) {
  ensureDir(targetDir);

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath);
      continue;
    }

    copyFile(sourcePath, targetPath);
  }
}

function exportPublicRepo(options = {}) {
  const outputDir = path.resolve(options.outputDir ?? defaultOutputDir);

  fs.rmSync(outputDir, { recursive: true, force: true });
  ensureDir(outputDir);

  copyFile(path.join(repoRoot, "LICENSE"), path.join(outputDir, "LICENSE"));

  for (const relativePath of filesToCopy) {
    copyFile(path.join(pluginRoot, relativePath), path.join(outputDir, relativePath));
  }

  for (const relativePath of directoriesToCopy) {
    copyDirectory(path.join(pluginRoot, relativePath), path.join(outputDir, relativePath));
  }

  copyFile(path.join(repoRoot, ".gitignore"), path.join(outputDir, ".gitignore"));

  const workflowPath = path.join(outputDir, ".github", "workflows", "release.yml");
  ensureDir(path.dirname(workflowPath));
  fs.writeFileSync(workflowPath, standaloneReleaseWorkflow, "utf8");

  return outputDir;
}

async function main() {
  const outputDir = exportPublicRepo({
    outputDir: process.argv[2],
  });
  console.log(`Exported standalone plugin repository into ${outputDir}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

module.exports = {
  exportPublicRepo,
};
