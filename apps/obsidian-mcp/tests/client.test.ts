import assert from "node:assert/strict";
import test from "node:test";

import { ObsidianBridgeClient } from "../src/client.js";

type FetchMock = typeof fetch;

function createJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("ObsidianBridgeClient sends bearer auth and parses results", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    assert.equal(String(input), "http://127.0.0.1:27155/health");
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer test-token");
    return createJsonResponse(200, { ok: true, result: { status: "ok" } });
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27155",
      token: "test-token",
      timeoutMs: 5000,
    });

    const result = await client.getHealth();
    assert.equal(result.status, "ok");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient raises bridge errors clearly", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    createJsonResponse(401, {
      ok: false,
      error: { code: "unauthorized", message: "bad token" },
    })) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27156",
      token: "bad-token",
      timeoutMs: 5000,
    });

    await assert.rejects(() => client.getHealth(), /Bridge request failed \(unauthorized\): bad token/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient scopes list and search operations to the configured project root", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: unknown }> = [];

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });

    return createJsonResponse(200, { ok: true, result: { notes: [], matches: [], total: 0 } });
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27157",
      token: "test-token",
      timeoutMs: 5000,
      projectRoot: "Central Vault/Project Alpha",
    });

    await client.listNotes({});
    await client.searchNotes({ query: "roadmap" });

    assert.deepEqual(requests, [
      {
        url: "http://127.0.0.1:27157/v1/notes/list",
        body: { folder: "Central Vault/Project Alpha" },
      },
      {
        url: "http://127.0.0.1:27157/v1/notes/search",
        body: { query: "roadmap", folder: "Central Vault/Project Alpha" },
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient prefixes writes and path-like identifiers with the configured project root", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: unknown }> = [];

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });

    return createJsonResponse(200, { ok: true, result: { created: true, updated: true, path: "Central Vault/Project Alpha/docs/Roadmap.md" } });
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27158",
      token: "test-token",
      timeoutMs: 5000,
      projectRoot: "Central Vault/Project Alpha",
    });

    await client.upsertNote({
      path: "docs/Roadmap",
      content: "# Roadmap",
      createFolders: true,
    });

    await client.patchFrontmatter({
      identifier: "docs/Roadmap",
      set: { owner: "alpha" },
    });

    assert.deepEqual(requests, [
      {
        url: "http://127.0.0.1:27158/v1/notes/upsert",
        body: {
          path: "Central Vault/Project Alpha/docs/Roadmap",
          content: "# Roadmap",
          createFolders: true,
        },
      },
      {
        url: "http://127.0.0.1:27158/v1/notes/patch-frontmatter",
        body: {
          identifier: "Central Vault/Project Alpha/docs/Roadmap",
          set: { owner: "alpha" },
        },
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient resolves basename identifiers inside the configured project root before reading", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: unknown }> = [];

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, body });

    if (url.endsWith("/v1/notes/search")) {
      return createJsonResponse(200, {
        ok: true,
        result: {
          matches: [
            {
              note: {
                path: "Central Vault/Project Alpha/docs/Roadmap.md",
                basename: "Roadmap",
              },
            },
          ],
          total: 1,
        },
      });
    }

    if (url.endsWith("/v1/notes/read")) {
      return createJsonResponse(200, {
        ok: true,
        result: {
          note: { path: "Central Vault/Project Alpha/docs/Roadmap.md" },
          content: "# Roadmap",
        },
      });
    }

    throw new Error(`Unexpected request: ${url}`);
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27159",
      token: "test-token",
      timeoutMs: 5000,
      projectRoot: "Central Vault/Project Alpha",
    });

    const result = await client.readNote("Roadmap");

    assert.deepEqual(requests, [
      {
        url: "http://127.0.0.1:27159/v1/notes/search",
        body: {
          query: "Roadmap",
          folder: "Central Vault/Project Alpha",
          limit: 200,
        },
      },
      {
        url: "http://127.0.0.1:27159/v1/notes/read",
        body: {
          identifier: "Central Vault/Project Alpha/docs/Roadmap.md",
        },
      },
    ]);

    assert.equal((result.note as { path: string }).path, "Central Vault/Project Alpha/docs/Roadmap.md");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient resolves basename identifiers before patching headings", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: unknown }> = [];

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, body });

    if (url.endsWith("/v1/notes/search")) {
      return createJsonResponse(200, {
        ok: true,
        result: {
          matches: [
            {
              note: {
                path: "Central Vault/Project Alpha/docs/Roadmap.md",
                basename: "Roadmap",
              },
            },
          ],
          total: 1,
        },
      });
    }

    if (url.endsWith("/v1/notes/patch-heading")) {
      return createJsonResponse(200, {
        ok: true,
        result: {
          updated: true,
          identifier: "Central Vault/Project Alpha/docs/Roadmap.md",
          heading: "Next Steps",
          mode: "append",
        },
      });
    }

    throw new Error(`Unexpected request: ${url}`);
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27161",
      token: "test-token",
      timeoutMs: 5000,
      projectRoot: "Central Vault/Project Alpha",
    });

    const result = await client.patchHeading({
      identifier: "Roadmap",
      heading: "Next Steps",
      content: "- ship it",
      mode: "append",
    });

    assert.deepEqual(requests, [
      {
        url: "http://127.0.0.1:27161/v1/notes/search",
        body: {
          query: "Roadmap",
          folder: "Central Vault/Project Alpha",
          limit: 200,
        },
      },
      {
        url: "http://127.0.0.1:27161/v1/notes/patch-heading",
        body: {
          identifier: "Central Vault/Project Alpha/docs/Roadmap.md",
          heading: "Next Steps",
          content: "- ship it",
          mode: "append",
        },
      },
    ]);

    assert.equal(result.updated, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ObsidianBridgeClient rejects invalid scoped paths before calling the bridge", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    return createJsonResponse(200, { ok: true, result: {} });
  }) as FetchMock;

  try {
    const client = new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27160",
      token: "test-token",
      timeoutMs: 5000,
      projectRoot: "Central Vault/Project Alpha",
    });

    await assert.rejects(
      () =>
        client.upsertNote({
          path: "../outside",
          content: "# nope",
        }),
      /vault root/,
    );

    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
