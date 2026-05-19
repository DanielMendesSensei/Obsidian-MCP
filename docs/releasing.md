# Releasing

This repository publishes two different public artifacts with different release flows.

## 1. MCP Server Release

Source of truth:

- `apps/obsidian-mcp/package.json`
- `apps/obsidian-mcp/README.md`
- `apps/obsidian-mcp/CHANGELOG.md`

Publishing prerequisites:

- create and verify your npm account
- for local CLI publishing, be ready to authenticate with `npm login`
- npm requires either account-level 2FA for publishing or a granular token that can bypass 2FA when you publish through automation
- the current package name assumes you own the npm user or org scope `@dan_cmos`; if your npm scope changes later, rename `apps/obsidian-mcp/package.json` before the first publish
- confirm the package name is still available before the very first publish

Pre-release checks:

```bash
npm run coverage
npm run test:mcp:docker
npm run check
npm run build
npm run pack:mcp
```

Release flow:

1. Run one of:
   - `npm --prefix apps/obsidian-mcp run version:patch`
   - `npm --prefix apps/obsidian-mcp run version:minor`
   - `npm --prefix apps/obsidian-mcp run version:major`
   - `npm --prefix apps/obsidian-mcp run version:prepatch`
   - `npm --prefix apps/obsidian-mcp run version:preminor`
   - `npm --prefix apps/obsidian-mcp run version:premajor`
   - `npm --prefix apps/obsidian-mcp run version:prerelease`
2. Review and finalize `apps/obsidian-mcp/CHANGELOG.md`.
3. Commit the version bump.
4. Create and push a tag in the format `mcp-vx.y.z`.
5. The `release-mcp.yml` workflow will:
   - install dependencies
   - run coverage, Docker validation, checks, and build
   - inspect the tarball
   - publish the package to npm when that exact version is not already on the registry
   - attach the tarball to a GitHub release

After npm publication, the package can also be registered in the MCP Registry using the `mcpName` value from `package.json`.

First local publish checklist:

1. Run `npm whoami` and confirm the correct npm account.
2. Run `npm run release:check` from the repo root.
3. Run `cd apps/obsidian-mcp && npm publish`.
4. If the first publish is successful, create and push the matching `mcp-vx.y.z` git tag so GitHub releases stay aligned with the npm version. The workflow will skip `npm publish` when that version is already on the registry.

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
