# Contributing

## Development Setup

1. Install Node.js 20 or later.
2. Clone the repository.
3. Run `npm run setup` from the repository root.

## Validation

Run these commands before opening a pull request:

- `npm run test`
- `npm run check`
- `npm run build`

If you touch packaging or release automation, also run:

- `npm run prepare:plugin-repo`
- `npm run pack:mcp`

## Scope

- Keep the bridge plugin generic and local-first.
- Keep project-specific workflows out of the reusable bridge and MCP apps.
- Keep vault paths and local secrets out of tracked files.

## Pull Requests

- Keep changes small and reviewable.
- Update documentation when behavior, setup, or release steps change.
- Add or update tests for public behavior changes.

## Release Notes

If your change affects installation, packaging, or the public tool contract, add a short release note summary in the pull request description.
