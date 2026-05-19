#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const options = parseArgs(process.argv.slice(2));
const cwd = path.resolve(options.cwd);
const testFiles = options.testFiles.length > 0 ? options.testFiles : discoverTestFiles(cwd, options.testsDir, options.testExt);

if (testFiles.length === 0) {
  console.error("No test files were found for coverage execution.");
  process.exit(1);
}

if (options.prepareScript) {
  runCommand("npm", ["run", options.prepareScript], cwd);
}

const outputFile = path.join(os.tmpdir(), `node-test-coverage-${process.pid}-${Date.now()}.log`);
const result = spawnSync("/bin/sh", ["-lc", buildCoverageCommand(outputFile, testFiles)], {
  cwd,
  encoding: "utf8",
});

const coverageOutput = fs.existsSync(outputFile) ? fs.readFileSync(outputFile, "utf8") : "";
cleanupFile(outputFile);

if (coverageOutput) {
  process.stdout.write(coverageOutput);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const coverageRows = parseCoverageRows(coverageOutput);
const targetRow = coverageRows.find((row) => row.file === options.coverageFile);

if (!targetRow) {
  console.error(`Coverage row not found for '${options.coverageFile}'.`);
  process.exit(1);
}

const failures = [];
if (targetRow.line < options.minLine) {
  failures.push(`line coverage ${formatPercent(targetRow.line)} is below ${formatPercent(options.minLine)}`);
}
if (targetRow.branch < options.minBranch) {
  failures.push(`branch coverage ${formatPercent(targetRow.branch)} is below ${formatPercent(options.minBranch)}`);
}
if (targetRow.funcs < options.minFuncs) {
  failures.push(`function coverage ${formatPercent(targetRow.funcs)} is below ${formatPercent(options.minFuncs)}`);
}

if (failures.length > 0) {
  console.error(`Coverage guard failed for '${options.coverageFile}': ${failures.join("; ")}.`);
  process.exit(1);
}

process.stdout.write(
  `Coverage guard passed for '${options.coverageFile}': ${formatPercent(targetRow.line)} lines, ${formatPercent(targetRow.branch)} branches, ${formatPercent(targetRow.funcs)} funcs.\n`,
);

function discoverTestFiles(cwd, testsDir, testExt) {
  if (!testsDir) {
    return [];
  }

  const absoluteTestsDir = path.resolve(cwd, testsDir);
  return fs
    .readdirSync(absoluteTestsDir)
    .filter((entry) => entry.endsWith(testExt))
    .sort()
    .map((entry) => path.join(testsDir, entry));
}

function formatPercent(value) {
  return `${value.toFixed(2)}%`;
}

function parseArgs(args) {
  const options = {
    coverageFile: "all files",
    cwd: ".",
    minBranch: null,
    minFuncs: null,
    minLine: null,
    prepareScript: null,
    testExt: null,
    testFiles: [],
    testsDir: null,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const nextValue = args[index + 1];

    switch (argument) {
      case "--coverage-file":
        options.coverageFile = requireValue(argument, nextValue);
        index += 1;
        break;
      case "--cwd":
        options.cwd = requireValue(argument, nextValue);
        index += 1;
        break;
      case "--min-branch":
        options.minBranch = parsePercent(argument, nextValue);
        index += 1;
        break;
      case "--min-funcs":
        options.minFuncs = parsePercent(argument, nextValue);
        index += 1;
        break;
      case "--min-line":
        options.minLine = parsePercent(argument, nextValue);
        index += 1;
        break;
      case "--prepare-script":
        options.prepareScript = requireValue(argument, nextValue);
        index += 1;
        break;
      case "--test-ext":
        options.testExt = requireValue(argument, nextValue);
        index += 1;
        break;
      case "--test-file":
        options.testFiles.push(requireValue(argument, nextValue));
        index += 1;
        break;
      case "--tests-dir":
        options.testsDir = requireValue(argument, nextValue);
        index += 1;
        break;
      default:
        console.error(`Unsupported argument: ${argument}`);
        process.exit(1);
    }
  }

  if (options.minLine === null || options.minBranch === null || options.minFuncs === null) {
    console.error("Coverage thresholds require --min-line, --min-branch, and --min-funcs.");
    process.exit(1);
  }

  if (options.testFiles.length === 0 && (!options.testsDir || !options.testExt)) {
    console.error("Provide either --test-file entries or both --tests-dir and --test-ext.");
    process.exit(1);
  }

  return options;
}

function parseCoverageRows(output) {
  return output
    .split(/\r?\n/u)
    .map((line) => stripAnsi(line))
    .map((line) => line.match(/^#\s+(.+?)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|/u))
    .filter(Boolean)
    .map((match) => ({
      branch: Number.parseFloat(match[3]),
      file: match[1].trim(),
      funcs: Number.parseFloat(match[4]),
      line: Number.parseFloat(match[2]),
    }));
}

function stripAnsi(value) {
  return value.replace(/\u001B\[[0-9;]*m/gu, "");
}

function parsePercent(flag, value) {
  const parsed = Number.parseFloat(requireValue(flag, value));
  if (!Number.isFinite(parsed)) {
    console.error(`${flag} requires a numeric value.`);
    process.exit(1);
  }
  return parsed;
}

function requireValue(flag, value) {
  if (!value) {
    console.error(`${flag} requires a value.`);
    process.exit(1);
  }
  return value;
}

function runCommand(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    stdio: "inherit",
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function buildCoverageCommand(outputFile, testFiles) {
  const commandParts = [quoteShellArg(process.execPath), "--experimental-test-coverage", "--test", ...testFiles.map(quoteShellArg)];
  return `${commandParts.join(" ")} > ${quoteShellArg(outputFile)} 2>&1`;
}

function cleanupFile(targetPath) {
  try {
    fs.rmSync(targetPath, { force: true });
  } catch {}
}

function quoteShellArg(value) {
  return `'${String(value).replace(/'/gu, `'\\''`)}'`;
}
