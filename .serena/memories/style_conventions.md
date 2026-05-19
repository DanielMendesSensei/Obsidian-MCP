# Style And Conventions
- TypeScript is compiled with `strict: true` in both apps.
- `apps/obsidian-mcp` uses ESM (`module: NodeNext`), while `apps/obsidian-bridge-plugin` uses CommonJS for Obsidian plugin compatibility.
- Code style observed in source and tests: double quotes, semicolons, trailing commas in multiline literals, PascalCase for classes/types, camelCase for functions/variables.
- Tests use Node's built-in `node:test` runner with `assert/strict`; no Jest/Vitest layer is present.
- Documentation and naming aim to stay generic/reusable rather than product-specific, except for intentional compatibility identifiers that must be preserved unless a migration is planned.
- There is no dedicated lint or formatter config in the repo right now; TypeScript checks serve as the main static validation.