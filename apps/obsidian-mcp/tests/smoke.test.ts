import assert from "node:assert/strict";
import test from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { ObsidianBridgeClient } from "../src/client.js";
import { createObsidianMcpServer } from "../src/index.js";

type FetchMock = typeof fetch;
type NoteRecord = {
  basename: string;
  content: string;
  path: string;
};

function createFixtureNotes(): NoteRecord[] {
  return [
    {
      basename: "Roadmap",
      path: "Projects/Alpha/docs/Roadmap.md",
      content: "# Roadmap\n\nAlpha plan",
    },
    {
      basename: "Meeting Notes",
      path: "Projects/Alpha/ops/Meeting Notes.md",
      content: "# Meeting Notes\n\nDiscussed rollout",
    },
    {
      basename: "Roadmap",
      path: "Projects/Beta/docs/Roadmap.md",
      content: "# Roadmap\n\nBeta plan",
    },
  ];
}

function firstTextContent(result: unknown): string {
  const content =
    typeof result === "object" && result && "content" in result && Array.isArray(result.content)
      ? result.content
      : [];
  const firstEntry = content[0];
  if (!firstEntry || typeof firstEntry !== "object" || !("text" in firstEntry) || typeof firstEntry.text !== "string") {
    throw new Error("Expected text content in MCP tool result");
  }
  return firstEntry.text;
}

function createJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("MCP tools operate against a bridge-compatible fetch fixture", async () => {
  const fixtureNotes = createFixtureNotes();
  const token = "test-token";
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
    if (authorization !== `Bearer ${token}`) {
      return createJsonResponse(401, { ok: false, error: { code: "unauthorized", message: "bad token" } });
    }

    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};

    if (url.pathname === "/health") {
      return createJsonResponse(200, { ok: true, result: { notes_count: fixtureNotes.length, status: "ok" } });
    }

    if (url.pathname === "/v1/notes/list") {
      const folder = typeof body.folder === "string" ? body.folder : "";
      const notes = fixtureNotes
        .filter((note) => !folder || note.path.startsWith(`${folder}/`) || note.path === folder)
        .map(({ basename, path }) => ({ basename, path }));

      return createJsonResponse(200, { ok: true, result: { notes, returned: notes.length, total: notes.length } });
    }

    if (url.pathname === "/v1/notes/search") {
      const folder = typeof body.folder === "string" ? body.folder : "";
      const query = typeof body.query === "string" ? body.query : "";
      const matches = fixtureNotes
        .filter((note) => !folder || note.path.startsWith(`${folder}/`) || note.path === folder)
        .filter((note) => note.path.includes(query) || note.basename.includes(query) || note.content.includes(query))
        .map(({ basename, path, content }) => ({
          note: { basename, path },
          preview: content,
          score: 100,
        }));

      return createJsonResponse(200, { ok: true, result: { matches, total: matches.length } });
    }

    if (url.pathname === "/v1/notes/read") {
      const identifier = String(body.identifier ?? "");
      const note = fixtureNotes.find((entry) => entry.path === identifier);
      if (!note) {
        return createJsonResponse(404, { ok: false, error: { code: "note_not_found", message: "missing note" } });
      }

      return createJsonResponse(200, {
        ok: true,
        result: {
          note: { basename: note.basename, path: note.path },
          content: note.content,
        },
      });
    }

    return createJsonResponse(404, { ok: false, error: { code: "not_found", message: "unknown route" } });
  }) as FetchMock;

  const mcpServer = createObsidianMcpServer({
    client: new ObsidianBridgeClient({
      baseUrl: "http://127.0.0.1:27124",
      token,
      timeoutMs: 5_000,
      projectRoot: "Projects/Alpha",
    }),
    serverInfo: { name: "obsidian-vault", version: "test" },
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "integration-test", version: "1.0.0" }, { capabilities: {} });

  try {
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

    const tools = await client.listTools();
    assert.ok(tools.tools.some((tool) => tool.name === "obsidian_read_note"));

    const listResult = await client.callTool({ name: "obsidian_list_notes", arguments: {} });
    const listText = firstTextContent(listResult);
    assert.match(listText, /Found 2 notes/);
    assert.doesNotMatch(listText, /Projects\/Beta/);

    const readResult = await client.callTool({
      name: "obsidian_read_note",
      arguments: { identifier: "Roadmap" },
    });
    const readText = firstTextContent(readResult);
    assert.match(readText, /Projects\/Alpha\/docs\/Roadmap\.md/);
    assert.match(readText, /Alpha plan/);
  } finally {
    globalThis.fetch = originalFetch;
    await client.close();
    await mcpServer.close();
  }
});
