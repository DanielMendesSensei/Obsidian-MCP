#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const releaseDir = path.join(rootDir, "release");
const sourceEntry = path.join(rootDir, "src", "main.ts");
const manifestPath = path.join(rootDir, "manifest.json");
const versionsPath = path.join(rootDir, "versions.json");

function loadEsbuild(packageRoot = rootDir) {
  try {
    return require(require.resolve("esbuild", { paths: [packageRoot] }));
  } catch (error) {
    throw new Error(
      "esbuild is required to package this Obsidian plugin. Install dependencies in apps/obsidian-bridge-plugin before running npm run build.",
      { cause: error },
    );
  }
}

async function packagePlugin(options = {}) {
  const currentRootDir = options.rootDir ?? rootDir;
  const currentReleaseDir = path.join(currentRootDir, "release");
  const currentSourceEntry = path.join(currentRootDir, "src", "main.ts");
  const currentManifestPath = path.join(currentRootDir, "manifest.json");
  const currentVersionsPath = path.join(currentRootDir, "versions.json");
  const esbuild = options.esbuild ?? loadEsbuild(currentRootDir);

  if (!fs.existsSync(currentSourceEntry)) {
    throw new Error(`Plugin entry not found: ${currentSourceEntry}`);
  }

  fs.rmSync(currentReleaseDir, { recursive: true, force: true });
  fs.mkdirSync(currentReleaseDir, { recursive: true });

  await esbuild.build({
    entryPoints: [currentSourceEntry],
    outfile: path.join(currentReleaseDir, "main.js"),
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "es2020",
    sourcemap: false,
    logLevel: "silent",
    external: ["obsidian", "electron"],
  });

  fs.copyFileSync(currentManifestPath, path.join(currentReleaseDir, "manifest.json"));
  if (fs.existsSync(currentVersionsPath)) {
    fs.copyFileSync(currentVersionsPath, path.join(currentReleaseDir, "versions.json"));
  }

  return currentReleaseDir;
}

async function main() {
  if (!fs.existsSync(sourceEntry)) {
    throw new Error(`Plugin entry not found: ${sourceEntry}`);
  }

  const packagedReleaseDir = await packagePlugin();
  console.log(`Packaged Vault Local Bridge into ${packagedReleaseDir}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

module.exports = {
  loadEsbuild,
  packagePlugin,
};
