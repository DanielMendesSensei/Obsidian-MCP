# Obsidian MCP Stack

Open-source Obsidian integration stack for local-first note automation.

This repository contains two deliverables:

- `apps/obsidian-bridge-plugin`
  `Vault Local Bridge`, an Obsidian desktop plugin that exposes an authenticated localhost bridge to the active vault.
- `apps/obsidian-mcp`
  `@dan_cmos/obsidian-vault-mcp`, an MCP server that talks to that bridge and exposes `obsidian_*` tools for local agents and automation.

## Why This Repository Exists

The bridge plugin and the MCP server are kept separate on purpose:

- the plugin owns access to the live Obsidian vault through the Obsidian runtime
- the MCP server owns agent-facing tools and client configuration
- consuming projects only need local bridge credentials and, optionally, a scoped vault root

## Quick Start

Install dependencies for both apps:

```bash
npm run setup
```

Validate the repository:

```bash
npm run test
npm run check
npm run build
```

Measure coverage and exercise the MCP test suite inside Docker:

```bash
npm run coverage
npm run test:mcp:docker
npm run test:plugin:local
```

Configure the MCP server for VS Code at the workspace root:

```text
.vscode/mcp.json
```

That workspace file uses `npx -y @dan_cmos/obsidian-vault-mcp` and prompts for the Obsidian bridge token at runtime instead of committing it to git.

## Local Configuration

The MCP server uses local-only environment variables:

```env
OBSIDIAN_BRIDGE_BASE_URL=http://127.0.0.1:27124
OBSIDIAN_BRIDGE_TOKEN=<copied-from-plugin>
OBSIDIAN_BRIDGE_PROJECT_ROOT=Central Vault/Example Project
```

`OBSIDIAN_BRIDGE_PROJECT_ROOT` is optional and scopes the MCP tools to one stable root inside a shared vault.

If you want workspace-local VS Code MCP setup, the committed `.vscode/mcp.json` already configures:

- `command: "npx"`
- `args: ["-y", "@dan_cmos/obsidian-vault-mcp"]`
- `OBSIDIAN_BRIDGE_BASE_URL=http://127.0.0.1:27124`
- `OBSIDIAN_BRIDGE_TOKEN` via a secure VS Code input prompt

If your Obsidian bridge is not on `127.0.0.1:27124`, edit `.vscode/mcp.json` accordingly. Add `OBSIDIAN_BRIDGE_PROJECT_ROOT` there if you want vault scoping enabled for this workspace.

## Repository Layout

```text
apps/
  obsidian-bridge-plugin/
  obsidian-mcp/
docs/
  obsidian-reusable-stack.md
  releasing.md
scripts/
  install-obsidian-bridge-plugin.sh
```

## Documentation

The public docs stay as versioned Markdown in `README.md` and `docs/` for now. A MkDocs site is intentionally deferred until the install and release surface stabilizes.

## Distribution Strategy

### MCP Server

The MCP server is prepared for npm publication from `apps/obsidian-mcp`.

- package name: `@dan_cmos/obsidian-vault-mcp`
- binary: `obsidian-vault-mcp`
- legacy binary alias: `multify-obsidian-mcp`
- optional MCP Registry identifier: `io.github.danielmendessensei/obsidian-vault`

### Obsidian Plugin

The plugin is built from this monorepo, but Obsidian community plugin submission expects a standalone plugin repository with `README.md`, `LICENSE`, and `manifest.json` at the repository root. To support that without splitting source ownership:

```bash
npm run prepare:plugin-repo
```

This exports a standalone plugin repository into `artifacts/vault-local-bridge-plugin/`, ready to seed a dedicated public plugin repository.

## Commands

- `npm run setup`
- `npm run test`
- `npm run coverage`
- `npm run check`
- `npm run build`
- `npm run test:mcp:docker`
- `npm run test:plugin:local`
- `npm run prepare:plugin-repo`
- `npm run release:check`

Per app:

- `npm --prefix apps/obsidian-mcp run dev`
- `npm --prefix apps/obsidian-mcp run build`
- `npm --prefix apps/obsidian-mcp run check`
- `npm --prefix apps/obsidian-mcp test`
- `npm --prefix apps/obsidian-mcp run test:coverage`
- `npm --prefix apps/obsidian-bridge-plugin run build`
- `npm --prefix apps/obsidian-bridge-plugin run check`
- `npm --prefix apps/obsidian-bridge-plugin test`
- `npm --prefix apps/obsidian-bridge-plugin run test:coverage`
- `npm --prefix apps/obsidian-bridge-plugin run test:coverage:bridge`
- `npm --prefix apps/obsidian-bridge-plugin run export:public-repo`

## Release Automation

- `.github/workflows/ci.yml`
  runs coverage, MCP backend Docker validation, typecheck, build, standalone plugin export, and MCP tarball inspection
- `.github/workflows/release-mcp.yml`
  publishes the MCP package on `mcp-v*` tags
- `.github/workflows/release-plugin.yml`
  builds plugin release assets on `plugin-v*` tags

Release details and manual publication steps live in [docs/releasing.md](docs/releasing.md).

## Compatibility Notes

- `OBSIDIAN_BRIDGE_BASE_URL` and `OBSIDIAN_BRIDGE_TOKEN` remain unchanged
- `OBSIDIAN_PROJECT_ROOT` is still accepted as a compatibility alias
- `obsidian_*` MCP tool names remain unchanged
- the legacy MCP binary alias `multify-obsidian-mcp` remains available
