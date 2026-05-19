import assert from "node:assert/strict";
import test from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import type { ObsidianBridgeClient } from "../src/client.js";
import { createObsidianMcpServer } from "../src/index.js";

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

function structuredContentOf(result: unknown): Record<string, unknown> {
  if (
    typeof result !== "object" ||
    !result ||
    !("structuredContent" in result) ||
    typeof result.structuredContent !== "object" ||
    !result.structuredContent
  ) {
    throw new Error("Expected structuredContent in MCP tool result");
  }

  return result.structuredContent as Record<string, unknown>;
}

test("createObsidianMcpServer forwards tool payloads and exposes write guidance", async () => {
  const calls: Array<{ method: string; payload?: unknown }> = [];
  const fakeClient = {
    async getHealth() {
      calls.push({ method: "getHealth" });
      return { notes_count: 3, project_root: "Projects/Alpha", status: "ok" };
    },
    async resolveNote(identifier: string) {
      calls.push({ method: "resolveNote", payload: identifier });
      return { basename: "Roadmap", path: "Projects/Alpha/docs/Roadmap.md" };
    },
    async readNote(identifier: string) {
      calls.push({ method: "readNote", payload: identifier });
      return {
        note: { path: "Projects/Alpha/docs/Checklist.md" },
        content: { markdown: "- ship it" },
      };
    },
    async searchNotes(payload: Record<string, unknown>) {
      calls.push({ method: "searchNotes", payload });
      return {
        matches: [
          {
            note: {
              basename: "Roadmap",
              path: "Projects/Alpha/docs/Roadmap.md",
            },
            preview: "Alpha plan",
            score: 100,
          },
        ],
        total: 1,
      };
    },
    async upsertNote(payload: Record<string, unknown>) {
      calls.push({ method: "upsertNote", payload });
      return { created: true, path: "Projects/Alpha/docs/Plan.md" };
    },
    async patchHeading(payload: Record<string, unknown>) {
      calls.push({ method: "patchHeading", payload });
      return {
        heading: "Next Steps",
        identifier: "Projects/Alpha/docs/Roadmap.md",
        mode: "append",
        updated: true,
      };
    },
    async patchFrontmatter(payload: Record<string, unknown>) {
      calls.push({ method: "patchFrontmatter", payload });
      return {
        identifier: "Projects/Alpha/docs/Roadmap.md",
        remove: ["draft"],
        updated: true,
      };
    },
  } as unknown as ObsidianBridgeClient;

  const server = createObsidianMcpServer({
    client: fakeClient,
    serverInfo: { name: "obsidian-vault", version: "test" },
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "server-test", version: "1.0.0" }, { capabilities: {} });

  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const tools = await client.listTools();
    assert.ok(tools.tools.some((tool) => tool.name === "obsidian_patch_heading"));
    assert.ok(tools.tools.some((tool) => tool.name === "obsidian_patch_frontmatter"));

    const prompts = await client.listPrompts();
    assert.ok(prompts.prompts.some((prompt) => prompt.name === "obsidian_write_safely"));

    const healthResult = await client.callTool({ name: "obsidian_health", arguments: {} });
    assert.match(firstTextContent(healthResult), /"project_root": "Projects\/Alpha"/);
    assert.deepEqual(structuredContentOf(healthResult), {
      notes_count: 3,
      project_root: "Projects/Alpha",
      status: "ok",
    });

    const resolveResult = await client.callTool({
      name: "obsidian_resolve_note",
      arguments: { identifier: "Roadmap" },
    });
    assert.match(firstTextContent(resolveResult), /Projects\/Alpha\/docs\/Roadmap\.md/);

    const readResult = await client.callTool({
      name: "obsidian_read_note",
      arguments: { identifier: "Checklist" },
    });
    assert.match(firstTextContent(readResult), /Path: Projects\/Alpha\/docs\/Checklist\.md/);
    assert.match(firstTextContent(readResult), /"markdown": "- ship it"/);

    const searchResult = await client.callTool({
      name: "obsidian_search_notes",
      arguments: { query: "Alpha", folder: "docs", limit: 5 },
    });
    assert.deepEqual(structuredContentOf(searchResult), {
      matches: [
        {
          note: {
            basename: "Roadmap",
            path: "Projects/Alpha/docs/Roadmap.md",
          },
          preview: "Alpha plan",
          score: 100,
        },
      ],
      total: 1,
    });

    const upsertResult = await client.callTool({
      name: "obsidian_upsert_note",
      arguments: { path: "docs/Plan.md", content: "# Plan", createFolders: true },
    });
    assert.deepEqual(structuredContentOf(upsertResult), {
      created: true,
      path: "Projects/Alpha/docs/Plan.md",
    });

    const patchHeadingResult = await client.callTool({
      name: "obsidian_patch_heading",
      arguments: {
        identifier: "Roadmap",
        heading: "Next Steps",
        content: "- ship it",
        mode: "append",
      },
    });
    assert.deepEqual(structuredContentOf(patchHeadingResult), {
      heading: "Next Steps",
      identifier: "Projects/Alpha/docs/Roadmap.md",
      mode: "append",
      updated: true,
    });

    const patchFrontmatterResult = await client.callTool({
      name: "obsidian_patch_frontmatter",
      arguments: {
        identifier: "Roadmap",
        set: { owner: "alpha" },
        remove: ["draft"],
      },
    });
    assert.deepEqual(structuredContentOf(patchFrontmatterResult), {
      identifier: "Projects/Alpha/docs/Roadmap.md",
      remove: ["draft"],
      updated: true,
    });

    const prompt = await client.getPrompt({ name: "obsidian_write_safely", arguments: {} });
    assert.equal(prompt.messages.length, 1);
    assert.equal(prompt.messages[0].content.type, "text");
    if (prompt.messages[0].content.type === "text") {
      assert.match(prompt.messages[0].content.text, /obsidian_patch_heading/);
      assert.match(prompt.messages[0].content.text, /obsidian_upsert_note/);
    }

    assert.deepEqual(calls, [
      { method: "getHealth" },
      { method: "resolveNote", payload: "Roadmap" },
      { method: "readNote", payload: "Checklist" },
      {
        method: "searchNotes",
        payload: { query: "Alpha", folder: "docs", limit: 5 },
      },
      {
        method: "upsertNote",
        payload: { path: "docs/Plan.md", content: "# Plan", createFolders: true },
      },
      {
        method: "patchHeading",
        payload: {
          identifier: "Roadmap",
          heading: "Next Steps",
          content: "- ship it",
          mode: "append",
        },
      },
      {
        method: "patchFrontmatter",
        payload: {
          identifier: "Roadmap",
          set: { owner: "alpha" },
          remove: ["draft"],
        },
      },
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});
