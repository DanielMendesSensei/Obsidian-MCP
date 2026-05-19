# Changelog

All notable changes to `@dan_cmos/obsidian-vault-mcp` will be documented in this file.

The format is based on Keep a Changelog, and this package follows Semantic Versioning.

## [Unreleased]

### Added

- Placeholder for upcoming MCP features.

### Changed

- Placeholder for backward-compatible behavior changes.

### Fixed

- Placeholder for backward-compatible fixes.

### Security

- Placeholder for security-relevant changes.

## [0.1.1] - 2026-05-19

### Fixed

- Corrected npm package metadata to point to `DanielMendesSensei/Obsidian-MCP` instead of the previous GitHub repository.
- Aligned the public MCP Registry identifier with the current GitHub owner namespace.

## [0.1.0] - 2026-05-19

### Added

- Initial public npm release for `@dan_cmos/obsidian-vault-mcp`.
- Authenticated Obsidian bridge client with optional `OBSIDIAN_BRIDGE_PROJECT_ROOT` scoping.
- Stable `obsidian_*` MCP tool surface for note health, listing, resolving, reading, searching, upserting, heading patching, and frontmatter patching.
- Release validation for coverage, typecheck, Docker-backed MCP tests, tarball inspection, and standalone plugin export.

### Security

- Bearer-token bridge authentication with no absolute vault path stored in git.
- Optional project-root scoping to constrain reads and writes inside shared vaults.
