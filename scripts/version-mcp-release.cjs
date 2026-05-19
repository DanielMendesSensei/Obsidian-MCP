#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const packageRoot = path.join(repoRoot, "apps", "obsidian-mcp");
const packageJsonPath = path.join(packageRoot, "package.json");
const versionSourcePath = path.join(packageRoot, "src", "version.ts");
const changelogPath = path.join(packageRoot, "CHANGELOG.md");

const args = process.argv.slice(2);
const options = parseArgs(args);
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
const currentVersion = packageJson.version;
const nextVersion = options.setVersion ?? bumpVersion(currentVersion, options.releaseType, options.preid);

packageJson.version = nextVersion;
fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");
fs.writeFileSync(versionSourcePath, `export const packageVersion = "${nextVersion}";\n`, "utf8");
upsertChangelog(nextVersion, options.releaseDate);

process.stdout.write(`@dan_cmos/obsidian-vault-mcp version updated: ${currentVersion} -> ${nextVersion}\n`);

function bumpVersion(currentVersion, releaseType, preid) {
  const parsed = parseVersion(currentVersion);
  switch (releaseType) {
    case "major":
      return formatVersion({
        major: parsed.major + 1,
        minor: 0,
        patch: 0,
        prerelease: null,
      });
    case "minor":
      return formatVersion({
        major: parsed.major,
        minor: parsed.minor + 1,
        patch: 0,
        prerelease: null,
      });
    case "patch":
      return formatVersion({
        major: parsed.major,
        minor: parsed.minor,
        patch: parsed.patch + 1,
        prerelease: null,
      });
    case "premajor":
      return formatVersion({
        major: parsed.major + 1,
        minor: 0,
        patch: 0,
        prerelease: `${preid}.0`,
      });
    case "preminor":
      return formatVersion({
        major: parsed.major,
        minor: parsed.minor + 1,
        patch: 0,
        prerelease: `${preid}.0`,
      });
    case "prepatch":
      return formatVersion({
        major: parsed.major,
        minor: parsed.minor,
        patch: parsed.patch + 1,
        prerelease: `${preid}.0`,
      });
    case "prerelease":
      return bumpPrerelease(parsed, preid);
    default:
      throw new Error(`Unsupported release type: ${releaseType}`);
  }
}

function bumpPrerelease(parsed, preid) {
  if (!parsed.prerelease) {
    return formatVersion({
      major: parsed.major,
      minor: parsed.minor,
      patch: parsed.patch + 1,
      prerelease: `${preid}.0`,
    });
  }

  const [currentPreid, currentNumber] = parsed.prerelease.split(".");
  if (currentPreid !== preid) {
    return formatVersion({
      major: parsed.major,
      minor: parsed.minor,
      patch: parsed.patch,
      prerelease: `${preid}.0`,
    });
  }

  const nextNumber = Number.parseInt(currentNumber ?? "0", 10) + 1;
  return formatVersion({
    major: parsed.major,
    minor: parsed.minor,
    patch: parsed.patch,
    prerelease: `${preid}.${nextNumber}`,
  });
}

function formatVersion({ major, minor, patch, prerelease }) {
  return prerelease ? `${major}.${minor}.${patch}-${prerelease}` : `${major}.${minor}.${patch}`;
}

function parseArgs(argv) {
  const options = {
    preid: "rc",
    releaseDate: new Date().toISOString().slice(0, 10),
    releaseType: "patch",
    setVersion: null,
  };

  if (argv.length === 0) {
    throw new Error("Usage: node scripts/version-mcp-release.cjs <patch|minor|major|prepatch|preminor|premajor|prerelease|--set-version X.Y.Z> [--preid rc] [--date YYYY-MM-DD]");
  }

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--preid") {
      options.preid = requireArg(argv[index + 1], "--preid");
      index += 1;
      continue;
    }
    if (value === "--date") {
      options.releaseDate = requireArg(argv[index + 1], "--date");
      index += 1;
      continue;
    }
    if (value === "--set-version") {
      options.setVersion = requireArg(argv[index + 1], "--set-version");
      validateVersion(options.setVersion);
      index += 1;
      continue;
    }

    options.releaseType = value;
  }

  return options;
}

function parseVersion(value) {
  validateVersion(value);
  const [core, prerelease = null] = value.split("-", 2);
  const [major, minor, patch] = core.split(".").map((entry) => Number.parseInt(entry, 10));
  return { major, minor, patch, prerelease };
}

function requireArg(value, flag) {
  if (!value) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

function upsertChangelog(version, releaseDate) {
  const changelog = fs.readFileSync(changelogPath, "utf8");
  const releaseHeader = `## [${version}] - ${releaseDate}`;
  if (changelog.includes(releaseHeader)) {
    return;
  }

  const unreleasedHeader = "## [Unreleased]";
  if (!changelog.includes(unreleasedHeader)) {
    throw new Error("CHANGELOG.md is missing the [Unreleased] section.");
  }

  const releaseTemplate = [
    releaseHeader,
    "",
    "### Added",
    "",
    "- Describe new backward-compatible functionality.",
    "",
    "### Changed",
    "",
    "- Describe notable behavior or packaging changes.",
    "",
    "### Fixed",
    "",
    "- Describe backward-compatible fixes.",
    "",
    "### Security",
    "",
    "- Describe security-relevant changes when applicable.",
    "",
  ].join("\n");

  const updated = changelog.replace(`${unreleasedHeader}\n`, `${unreleasedHeader}\n\n${releaseTemplate}`);
  fs.writeFileSync(changelogPath, updated, "utf8");
}

function validateVersion(value) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value)) {
    throw new Error(`Invalid semantic version: ${value}`);
  }
}
