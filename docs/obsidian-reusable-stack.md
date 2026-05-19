# Reusable Obsidian Bridge Stack

> Last updated: 2026-05-19
> Status: Active

This repository contains a reusable Obsidian integration stack:

- an Obsidian desktop plugin that exposes an authenticated local HTTP bridge
- an MCP server that consumes that bridge

The stack is designed to be reusable by any project without storing vault filesystem paths in git.

## Components

- `apps/obsidian-bridge-plugin`
- `apps/obsidian-mcp`
- `scripts/install-obsidian-bridge-plugin.sh`

## Responsibility Split

- The bridge plugin owns access to the live Obsidian vault through the Obsidian runtime.
- The MCP server owns agent-facing tools and local client configuration.
- Project-specific workflows should live outside the generic bridge and MCP implementation.

## Reuse Contract

Any consuming project should be able to reuse the stack with only:

- a local bridge base URL
- a local bridge bearer token
- optional project-scoped local configuration for a vault root

No consuming project should need:

- a tracked vault filesystem path
- machine-local Windows or WSL paths in git
- project-specific note templates or workflow state inside the generic apps

## Central Vault Model

When multiple projects share one Obsidian vault, each project should operate inside its own stable root. Example:

- `Central Vault/Project Alpha`
- `Central Vault/Project Beta`
- `Shared/Templates`

The reusable stack should let each consuming project stay inside its own project root while still pointing to the same bridge.

## Client Scoping Contract

The current client-side contract is:

- `OBSIDIAN_BRIDGE_BASE_URL`
- `OBSIDIAN_BRIDGE_TOKEN`
- optional `OBSIDIAN_BRIDGE_PROJECT_ROOT`

When `OBSIDIAN_BRIDGE_PROJECT_ROOT` is set in the MCP client, read and write operations are scoped to that root before they reach the bridge. This lets multiple repos share one vault while keeping a stable per-project prefix.

## Public Distribution Notes

- The plugin now uses the public id `vault-local-bridge`.
- The plugin still migrates the legacy `multify-obsidian-bridge-token` secret forward when possible.
- The MCP app keeps the legacy `multify-obsidian-mcp` bin alias.
- The `obsidian_*` MCP tool names remain unchanged.
- `OBSIDIAN_BRIDGE_BASE_URL` and `OBSIDIAN_BRIDGE_TOKEN` remain unchanged.
- The monorepo can export a standalone plugin repository for Obsidian submission through `npm run prepare:plugin-repo`.

## Security Baseline

- Keep only bridge connection secrets in local user configuration.
- Keep vault paths inside Obsidian, not in tracked repo files.
- Prefer project-scoped local configuration over hard-coded repo assumptions.
- Keep the bridge bound to loopback unless a deliberate WSL or LAN exception is configured.

## Extraction Note

This repository was extracted from a larger product repository. Some compatibility identifiers remain intentionally until downstream consumers can migrate safely.
