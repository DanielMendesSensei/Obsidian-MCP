# Vault Local Bridge

`Vault Local Bridge` is an Obsidian desktop plugin that exposes an authenticated localhost bridge for MCP servers and other local automation clients.

## Security Model

- the plugin discovers the active vault through the official Obsidian API
- the bridge binds to a configurable local host
- the default host is `127.0.0.1`
- requests require a bearer token
- non-loopback clients must be explicitly allowlisted by IP or CIDR
- the bearer token is stored in Obsidian `SecretStorage` when available

## Build

```bash
npm install --package-lock=false
npm test
npm run check
npm run build
```

Useful scripts:

- `npm run build:dist`: compile TypeScript sources into `dist/`
- `npm run package:plugin`: bundle the Obsidian release files into `release/`
- `npm run export:public-repo`: export a standalone plugin repository into `artifacts/vault-local-bridge-plugin/`

The release bundle is produced in `release/`.

## Install Into Obsidian

1. Build the plugin.
2. Copy the contents of `release/` into your Obsidian plugins folder.
3. Use `vault-local-bridge` as the plugin folder name.
4. Enable the plugin in Obsidian.
5. Open the plugin settings and copy the generated bearer token into your local MCP client configuration.

If your MCP client runs in WSL:

- set `Listen host` to the Windows `vEthernet (WSL)` IP visible from WSL
- set `Allowed client CIDRs` to the WSL subnet CIDR

## Local Client Environment

```env
OBSIDIAN_BRIDGE_BASE_URL=http://127.0.0.1:27124
OBSIDIAN_BRIDGE_TOKEN=<copied-from-plugin-settings>
```

Windows Obsidian plus WSL client:

```env
OBSIDIAN_BRIDGE_BASE_URL=http://<windows-wsl-host-ip>:27124
OBSIDIAN_BRIDGE_TOKEN=<copied-from-plugin-settings>
```

## Migration Note

Pre-open-source builds used a legacy secret key. This plugin migrates that secret forward automatically when it can still read it from Obsidian `SecretStorage`, but existing users may need to reconfigure plugin settings after installing the public plugin id.

## Public Distribution

This monorepo is the source of truth, but Obsidian community plugin submission expects a standalone plugin repository.

Export that repository snapshot with:

```bash
npm run export:public-repo
```

Then push `artifacts/vault-local-bridge-plugin/` to a dedicated public GitHub repository for submission.

## HTTP Contract

Current routes:

- `GET /health`
- `POST /v1/notes/list`
- `POST /v1/notes/resolve`
- `POST /v1/notes/read`
- `POST /v1/notes/search`
- `POST /v1/notes/upsert`
- `POST /v1/notes/patch-frontmatter`
- `POST /v1/notes/patch-heading`
