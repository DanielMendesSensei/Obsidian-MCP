# Releasing

This repository publishes two different public artifacts with different release flows.

## 1. MCP Server Release

Source of truth:

- `apps/obsidian-mcp/package.json`
- `apps/obsidian-mcp/README.md`

Pre-release checks:

```bash
npm run coverage
npm run test:mcp:docker
npm run check
npm run build
npm run pack:mcp
```

Release flow:

1. Update the version in `apps/obsidian-mcp/package.json`.
2. Commit the version bump.
3. Create and push a tag in the format `mcp-vx.y.z`.
4. The `release-mcp.yml` workflow will:
   - install dependencies
   - run coverage, Docker validation, checks, and build
   - inspect the tarball
   - publish the package to npm
   - attach the tarball to a GitHub release

After npm publication, the package can also be registered in the MCP Registry using the `mcpName` value from `package.json`.

## 2. Plugin Release Assets

Source of truth:

- `apps/obsidian-bridge-plugin/manifest.json`
- `apps/obsidian-bridge-plugin/versions.json`
- `apps/obsidian-bridge-plugin/README.md`

Pre-release checks:

```bash
npm run coverage
npm run check
npm run build
```

Release flow:

1. Update the version in `apps/obsidian-bridge-plugin/manifest.json`.
2. Update `versions.json` only if `minAppVersion` changes.
3. Commit the version bump.
4. Create and push a tag in the format `plugin-vx.y.z`.
5. The `release-plugin.yml` workflow will:
   - install dependencies
   - run tests, checks, and build
   - export a standalone plugin repository snapshot
   - create a GitHub release with `main.js`, `manifest.json`, and `versions.json`

## 3. Obsidian Community Plugin Submission

The Obsidian submission process expects the plugin repository root to contain `README.md`, `LICENSE`, and `manifest.json`, and release assets to be published from that repository.

Because this repository is a monorepo, the plugin should be exported before submission:

```bash
npm run prepare:plugin-repo
```

That command writes a standalone plugin repository to:

```text
artifacts/vault-local-bridge-plugin/
```

Recommended submission flow:

1. Export the standalone plugin repository.
2. Push the exported directory to a dedicated public GitHub repository for the plugin.
3. Run releases from that dedicated repository using the generated `.github/workflows/release.yml`.
4. Submit that plugin repository to the Obsidian Community Plugins directory.
