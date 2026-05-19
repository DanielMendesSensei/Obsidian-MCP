# Obsidian MCP Stack Overview
- Purpose: reusable Obsidian integration stack with two apps: an Obsidian desktop bridge plugin and an MCP server that exposes `obsidian_*` tools.
- Tech stack: TypeScript, Node.js 20+, `@modelcontextprotocol/sdk`, Zod, Obsidian API, Node built-in test runner.
- Repository shape: root orchestration package plus `apps/obsidian-mcp`, `apps/obsidian-bridge-plugin`, `docs/`, and `scripts/`.
- `apps/obsidian-mcp`: stdio MCP server that talks to the local bridge over HTTP and optionally scopes requests to `OBSIDIAN_BRIDGE_PROJECT_ROOT`.
- `apps/obsidian-bridge-plugin`: Obsidian desktop-only plugin that starts a localhost HTTP bridge backed by the active vault, token auth, and optional CIDR allowlist.
- Important docs: `README.md`, `AI_CONTINUATION.md`, `docs/obsidian-reusable-stack.md`, app READMEs.
- Current notable constraints: compatibility aliases remain (`multify-obsidian-bridge`, `multify-obsidian-mcp`), vault filesystem paths must stay out of git, and project-specific workflow logic should stay outside the generic apps.